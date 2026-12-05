import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { isResearchNotice, RESEARCH_NOTICE } from '../src/lib/manuals.js'
import { EMPTY_STREAM, mergeStreamEvent, selectAdviceResult } from '../src/lib/results.js'

let server, Results, App, config
before(async () => {
  server = await createServer({ server: { middlewareMode: true }, appType: 'custom' })
  Results = (await server.ssrLoadModule('/src/components/Results.jsx')).default
  App = (await server.ssrLoadModule('/src/App.jsx')).default
  config = (await server.ssrLoadModule('/src/api/analysis.js')).DEFAULT_CONFIG
})
after(async () => { await server?.close() })

const source = {
  document_id: 'manual', document_name: '119구급상황관리센터 상담 매뉴얼.pdf',
  pdf_page: 13, printed_page: '6', protocol_id: 'P03',
  question_id: 'PRIVATE_QUESTION_ID', original_question_id: '99',
}

test('disabled AI preserves detected symptoms and omits old question recommendations', () => {
  const html = renderToStaticMarkup(createElement(Results, {
    llmEnabled: false, operation: 'idle', streamState: EMPTY_STREAM,
    result: { status: 'completed', transcript: { text: '팔이 마비됐어요', provider: 'local' },
      symptoms: [{ code: 'general_weakness', label: '전신쇠약', score: 0.6 }],
      rag: { advice_status: 'disabled', advice: [], questions: [
        { question: '이전 후속 질문', source },
      ], state: { fields: {} }, safety_alerts: [] },
      warnings: [] },
  }))
  assert.doesNotMatch(html, /상담 요약|긴급도|이전 후속 질문/)
  assert.match(html, /전신쇠약/)
  assert.match(html, /AI 조언이 꺼져 있습니다/)
})

test('text results group up to two examples under each advice item and hide citations', () => {
  const rag = {
    summary: '환자가 두통과 구토를 호소합니다.', summary_provider: 'llm',
    advice_status: 'completed',
    advice: [
      { field: 'location', text: '환자의 정확한 위치를 확인하세요.',
        examples: ['환자는 지금 어디에 계신가요?', '주소가 어떻게 되나요?', '세 번째 예시'] },
      { field: 'symptom_presence:laceration', text: '찢어진 상처가 있는지 확인하세요.',
        examples: [], suspected_symptom: '열상' },
      { field: 'age', text: '세 번째 조언', examples: [] },
    ],
    questions: [{
      question: '두통이 있는 환자분은 지금 의식이 또렷한가요?',
      reason: '현재 의식 상태가 확인되지 않았습니다.',
      priority: 1, related_symptom: '두통', source, supporting_sources: [source],
    }],
    state: { fields: {} }, message: '원문 근거 질문입니다.',
    research_notice: RESEARCH_NOTICE, safety_alerts: [],
    classification_references: [], instruction_references: [],
  }
  const html = renderToStaticMarkup(createElement(Results, {
    result: {
      rag, analysis: null, transcript: { text: '머리가 아프고 토해요.', provider: 'text' },
      warnings: [RESEARCH_NOTICE, '화자 분류를 확인해 주세요.'],
    },
    streamState: EMPTY_STREAM, operation: 'idle',
  }))
  assert.match(html, /상담 요약/)
  assert.match(html, /LLM 요약/)
  assert.match(html, /환자가 두통과 구토를 호소합니다./)
  assert.doesNotMatch(html, /현재 의식 상태가 확인되지 않았습니다./)
  assert.doesNotMatch(html, /긴급도|LLM 검토 제안|상담 정보 확인 상태|원문 조건/)
  assert.match(html, /환자의 정확한 위치를 확인하세요.<\/p><\/div><ul class="advice-examples"/)
  assert.match(html, /환자는 지금 어디에 계신가요/)
  assert.match(html, /주소가 어떻게 되나요/)
  assert.match(html, /찢어진 상처가 있는지 확인하세요.<\/p><span class="advice-suspected-symptom">의심 증상: 열상<\/span><\/div><\/li>/)
  assert.equal((html.match(/의심 증상:/g) || []).length, 1)
  assert.doesNotMatch(html, /119구급상황관리센터 상담 매뉴얼|PDF 13쪽|세 번째 예시|세 번째 조언/)
  assert.doesNotMatch(html, /href=|<iframe|<embed|<object|PRIVATE_QUESTION_ID|질문 ID|원문 번호|\.pdf/)
  assert.doesNotMatch(html, /오래된 첨부 매뉴얼|의료 전문가 검증 전/)
  assert.match(html, /화자 분류를 확인해 주세요./)
})

test('late symptom classification hides matching estimated advice and keeps other advice', () => {
  const transcript = { text: '가상 신고', provider: 'test' }
  const rag = { advice_status: 'completed', advice: [
    { field: 'symptom_presence:headache', text: '두통이 있는지 확인하세요.', suspected_symptom: '두통' },
    { field: 'symptom_detail:headache', text: '두통이 언제 시작됐는지 확인하세요.' },
    { field: 'symptom_presence:dizziness', text: '어지럼이 있는지 확인하세요.', suspected_symptom: '어지러움' },
  ] }
  const initial = mergeStreamEvent(EMPTY_STREAM, {
    type: 'update', stage: 'analysis', sequence: 1, data: { transcript, rag },
  })
  const streamState = mergeStreamEvent(initial, {
    type: 'update', stage: 'symptoms', sequence: 1,
    data: { transcript, symptom_provider: 'test', symptoms: [{ code: 'headache', label: '두통' }] },
  })
  const html = renderToStaticMarkup(createElement(Results, { streamState, operation: 'recording' }))
  assert.doesNotMatch(html, /두통이 있는지 확인하세요/)
  assert.match(html, /두통이 언제 시작됐는지 확인하세요/)
  assert.match(html, /어지럼이 있는지 확인하세요/)
})

test('immediate review does not display manual warning text in the advice panel', () => {
  const html = renderToStaticMarkup(createElement(Results, {
    streamState: EMPTY_STREAM,
    operation: 'idle',
    result: {
      transcript: { text: '환자 신고', provider: 'text' },
      rag: {
        advice_status: 'completed',
        advice: [{ field: 'location', text: '환자의 위치를 확인하세요.', examples: [] }],
        requires_immediate_operator_review: true,
        message: '즉시 상담원 확인이 필요한 원문 위험 조건입니다.',
        safety_alerts: [
          { text: '심정지/호흡정지로 간주한다.', source },
          { text: '수보 후 즉시 시작하는 것을 원칙으로 함', source },
        ],
      },
    },
  }))

  assert.match(html, /환자의 위치를 확인하세요/)
  assert.doesNotMatch(html, /원문 위험 조건|심정지\/호흡정지|수보 후 즉시/)
})

test('old manual notice occurs once at the bottom of the full page', () => {
  const previous = config.rag_enabled
  config.rag_enabled = true
  try {
    const html = renderToStaticMarkup(createElement(App))
    assert.equal(html.split('오래된 첨부 매뉴얼').length - 1, 1)
    const footer = html.match(/<footer class="page-footer">([\s\S]*?)<\/footer>/)?.[1]
    assert.match(footer, /오래된 첨부 매뉴얼/)
    assert.doesNotMatch(html.slice(0, html.indexOf('<footer class="page-footer">')), /의료 전문가 검증 전/)
  } finally {
    config.rag_enabled = previous
  }
})

test('raw utterances never substitute for an LLM summary when the model is unavailable', () => {
  const html = renderToStaticMarkup(createElement(Results, {
    result: {
      rag: {
        summary: null, summary_provider: 'unavailable',
        questions: [], state: { fields: {} }, safety_alerts: [],
        classification_references: [], instruction_references: [],
        message: '원문 질문 없음', llm_status: 'unavailable', llm_error_code: 'INVALID_REQUEST',
      },
      transcript: { text: '머리가 아파요.', provider: 'text' },
    },
    streamState: EMPTY_STREAM, operation: 'idle',
  }))
  assert.match(html, /LLM 요약을 아직 생성하지 못했습니다/)
  assert.doesNotMatch(html, /발화 발췌/)
  assert.equal(isResearchNotice(RESEARCH_NOTICE), true)
  assert.equal(isResearchNotice('화자 모델 미연결'), false)
})

test('unavailable advice uses the same placement as the empty symptom card', () => {
  const html = renderToStaticMarkup(createElement(Results, {
    result: {
      rag: { advice_status: 'unavailable', advice: [] },
      transcript: { text: '신고 대화', provider: 'text' },
    },
    streamState: EMPTY_STREAM, operation: 'idle',
  }))
  assert.match(html, /class="symptom-section"><div class="empty-insight" role="status">[^]*?<p>조언을 불러오지 못했습니다./)
})

test('pending advice uses the same placement as the empty symptom card', () => {
  const html = renderToStaticMarkup(createElement(Results, {
    result: { transcript: { text: '신고 대화', provider: 'text' }, rag: { advice: [] } },
    streamState: EMPTY_STREAM, operation: 'idle',
  }))
  assert.match(html, /class="symptom-section"><div class="empty-insight" role="status">[^]*?<p>상담 조언이 준비되면 여기에 표시됩니다./)
})

test('late RAG summaries cannot replace a newer conversation summary', () => {
  const data = (summary) => ({
    transcript: { text: summary }, rag: { summary, summary_provider: 'llm' },
  })
  let state = mergeStreamEvent(EMPTY_STREAM, { type: 'update', stage: 'analysis', sequence: 2, data: data('최신 요약') })
  state = mergeStreamEvent(state, { type: 'update', stage: 'analysis', sequence: 1, data: data('이전 요약') })
  assert.equal(state.data.rag.summary, '최신 요약')
})

test('a temporary LLM failure retains the last summary without replacing it with utterances', () => {
  const base = { transcript: { text: '원본 발화' }, rag: {
    summary: '환자가 두통을 호소합니다.', summary_provider: 'llm',
  } }
  let state = mergeStreamEvent(EMPTY_STREAM, {
    type: 'update', stage: 'analysis', sequence: 1, data: base,
  })
  state = mergeStreamEvent(state, {
    type: 'update', stage: 'audio', sequence: 2, processing_lag_seconds: 3,
    data: { transcript: { text: '새 원본 발화' }, rag: {
      summary: null, summary_provider: 'pending',
    } },
  })
  assert.equal(state.lastSummary.text, '환자가 두통을 호소합니다.')
  assert.equal(state.lastSummary.sequence, 1)
  assert.equal(state.data.rag.summary, null)
  assert.equal(state.processingLagSeconds, 3)
})

test('late completed advice keeps the latest transcript and independent summary cursor', () => {
  const current = { advice_status: 'pending', advice: [], state: { fields: {} } }
  let state = mergeStreamEvent(EMPTY_STREAM, {
    type: 'update', stage: 'audio', sequence: 3,
    data: { transcript: { text: '최신 발화' }, rag: current },
  })
  const advice = { field: 'location', text: '환자의 위치 확인', examples: [] }
  state = mergeStreamEvent(state, {
    type: 'update', stage: 'analysis', sequence: 2, data: {
      transcript: { text: '이전 발화' },
      rag: { advice_status: 'completed', advice: [advice],
        summary: '완성된 LLM 요약', summary_provider: 'llm' },
    },
  })
  assert.equal(state.data.transcript.text, '최신 발화')
  assert.equal(state.data.rag, current)
  assert.equal(state.lastSummary.text, '완성된 LLM 요약')
  assert.deepEqual(selectAdviceResult(null, state).advice, [advice])
})

test('final transcript revisions keep the last example visible until summary arrives', () => {
  const advice = { field: 'location', text: '위치 확인', examples: ['지금 어디에 계신가요?'] }
  let state = mergeStreamEvent(EMPTY_STREAM, {
    type: 'update', stage: 'analysis', sequence: 1,
    data: { transcript: { text: '신고', revision: 0 }, rag: { advice_status: 'completed', advice: [advice] } },
  })
  state = mergeStreamEvent(state, {
    type: 'update', stage: 'audio', sequence: 2,
    data: { transcript: { text: '다시 인식된 신고', revision: 1 } },
  }, true)
  assert.deepEqual(selectAdviceResult(null, state, true).advice, [advice])
  state = mergeStreamEvent(state, {
    type: 'update', stage: 'analysis', sequence: 2,
    data: { transcript: { text: '다시 인식된 신고', revision: 1 },
      rag: { advice_status: 'completed', advice: [advice], summary: '최종 요약', summary_provider: 'llm' } },
  }, true)
  assert.deepEqual(selectAdviceResult(null, state).advice, [advice])
})

test('stream advice drops resolved and unsafe checks while a new result is pending', () => {
  const breathing = { field: 'breathing', text: '호흡 상태 확인', examples: [] }
  const location = { field: 'location', text: '위치 확인', examples: [] }
  const current = { advice_status: 'pending', advice: [], state: {
    fields: { breathing: { status: 'confirmed', value: 'present' } },
  } }
  const state = { ...EMPTY_STREAM, transcriptSequence: 3, data: { rag: current }, lastAdvice: {
    sequence: 2, items: [breathing, location],
  } }
  assert.deepEqual(selectAdviceResult(null, state).advice, [breathing, location])
  current.requires_immediate_operator_review = true
  assert.deepEqual(selectAdviceResult(null, state).advice, [location])
  current.state.fields.location = { status: 'confirmed' }
  assert.equal(selectAdviceResult(null, state), current)
})

test('retired acoustic data is never rendered', () => {
  const html = renderToStaticMarkup(createElement(Results, {
    result: {
      rag: {
        summary: null, summary_provider: 'pending', llm_status: 'not_requested',
        questions: [], state: { fields: {} }, safety_alerts: [],
        classification_references: [], instruction_references: [], message: '근거 확인',
      },
      transcript: { text: '대화 입력', provider: 'text' },
      audio_signals: {
        available: true, crying_detected: true,
        speaking_rate_per_minute: 120, breathing_distress_detected: true,
      },
    },
    streamState: EMPTY_STREAM, operation: 'idle',
  }))
  assert.doesNotMatch(html, /음성 상태|말속도|울음 감지|긴급도/)
})
