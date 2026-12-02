import { publicErrorMessage } from './error-messages.js'

export const EMPTY_STREAM = {
  data: null,
  transcriptSequence: 0,
  analysisSequence: 0,
  settledSequence: 0,
  symptomSequence: 0,
  localQuestionSequence: 0,
  ragSequence: 0,
  symptomError: null,
  analysisError: null,
  lastSummary: null,
  lastAdvice: null,
  processingLagSeconds: 0,
  revisionSequence: 0,
}

function mergeTranscript(previous, incoming) {
  const current = previous?.transcript
  const transcript = incoming.transcript
  const coverage = previous?.speakers?.processed_until
  if (!current || !transcript || (current.revision || 0) !== (transcript.revision || 0) ||
      !(coverage > (incoming.speakers?.processed_until ?? 0))) {
    return { transcript, speakers: incoming.speakers }
  }

  // Delayed symptom or advice updates may carry an earlier speaker snapshot.
  const key = (segment) => JSON.stringify([segment.start, segment.end, segment.text])
  const priorSegments = new Map((current.segments || []).map((segment) => [key(segment), segment]))
  return {
    speakers: previous.speakers,
    transcript: {
      ...transcript,
      diarization_available: current.diarization_available,
      segments: (transcript.segments || []).map((segment) => {
        const prior = priorSegments.get(key(segment))
        return prior
          ? { ...segment, speaker: prior.speaker, speaker_id: prior.speaker_id }
          : segment
      }),
    },
  }
}

// Audio, symptom and Gemini events can arrive out of order.
export function mergeStreamEvent(previous, event, keepAdvice = false) {
  if (event.type !== 'update' || !event.data) return previous
  const { sequence, stage, data } = event
  const next = { ...previous, data: { ...(previous.data || data) } }
  if ((data.transcript?.revision || 0) > (previous.data?.transcript?.revision || 0)) {
    next.revisionSequence = sequence
    next.lastSummary = null
    if (!keepAdvice) next.lastAdvice = null
    next.data.analysis = null
    next.data.symptoms = []
    next.data.symptom_provider = null
    next.data.local_questions = []
    next.data.rag = null
    next.data.manual_grounded = false
    next.analysisError = next.symptomError = null
  }
  if (sequence < (next.revisionSequence || 0)) return next
  // Audio and LLM have independent cursors: a newer audio window must not
  // discard an LLM summary that is newer than the last completed LLM work.
  if (data.rag?.summary_provider === 'llm' && data.rag.summary &&
      sequence >= (previous.lastSummary?.sequence || 0)) {
    next.lastSummary = { text: data.rag.summary, sequence }
  }
  if ((data.rag?.advice_status === 'completed' || data.rag?.advice?.length) &&
      sequence >= (next.lastAdvice?.sequence || 0)) {
    next.lastAdvice = { items: data.rag.advice || [], sequence }
  }
  if (data.rag && sequence >= (previous.ragSequence || 0)) {
    next.data.rag = data.rag
    next.data.manual_grounded = data.manual_grounded
    next.ragSequence = sequence
  }
  if (sequence >= previous.transcriptSequence) {
    next.processingLagSeconds = Math.max(0, event.processing_lag_seconds || 0)
    next.transcriptSequence = sequence
    Object.assign(next.data, mergeTranscript(previous.data, data), {
      warnings: data.warnings,
      is_demo: data.is_demo,
    })
  }
  if ((stage === 'symptoms' || data.symptom_provider || data.symptoms?.length || data.analysis) && sequence >= previous.symptomSequence) {
    next.data.symptoms = data.symptoms
    next.data.symptom_provider = data.symptom_provider
    next.symptomSequence = sequence
    if (stage === 'symptoms' || data.symptom_provider) {
      next.symptomError = stage === 'symptoms' && event.error ? publicErrorMessage(event.error.code) : null
    }
  }
  if (data.local_questions?.length && sequence >= previous.localQuestionSequence) {
    next.data.local_questions = data.local_questions
    next.localQuestionSequence = sequence
  }
  if (stage === 'analysis' && sequence >= previous.settledSequence) {
    next.settledSequence = sequence
    next.analysisError = event.error ? {
      code: event.error.code,
      message: publicErrorMessage(event.error.code),
    } : null
    if (data.analysis) {
      next.data.analysis = data.analysis
      next.analysisSequence = sequence
    }
  }
  if (sequence >= previous.transcriptSequence && (stage === 'analysis' || sequence > previous.settledSequence)) next.data.status = data.status
  return next
}

export function selectQuestions(result, streamState) {
  const data = result || streamState.data
  const local = !result && Boolean(data?.local_questions?.length) &&
    (!data.analysis || streamState.localQuestionSequence > streamState.analysisSequence)
  return { local, questions: (local ? data.local_questions : data?.analysis?.recommended_questions) || [] }
}

export function selectAdviceResult(result, streamState, finishing = false) {
  const current = (result || streamState.data)?.rag
  const last = streamState.lastAdvice
  if (!result && finishing && last && current?.advice_status !== 'completed') {
    return { ...current, advice_status: 'completed', advice: last.items }
  }
  const stillCurrent = current?.advice_status === 'unavailable' && last?.sequence === streamState.ragSequence
  if (result || !current || current.advice?.length ||
      (current.advice_status !== 'pending' && !stillCurrent) || !last ||
      streamState.transcriptSequence - last.sequence > 2) return current
  const fields = current.state?.fields || {}
  const advice = last.items.filter((item) => {
    if (current.requires_immediate_operator_review && !['location', 'callback'].includes(item.field))
      return false
    const fact = fields[item.field]
    if (fact?.status !== 'confirmed') return true
    return ['consciousness', 'breathing'].includes(item.field) && fact.value === 'present'
  })
  return advice.length ? { ...current, advice } : current
}

export function formatTime(seconds = 0) {
  const safe = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0
  return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`
}

export function validateFile(file, config) {
  if (!file || file.size === 0) return '비어 있는 파일이에요. 다른 음성 파일을 선택해 주세요.'
  const extension = file.name.split('.').pop().toLowerCase()
  if (!config.supported_audio_formats.includes(extension)) return `지원하는 파일 형식은 ${config.supported_audio_formats.join(', ')}예요.`
  if (file.size > config.max_upload_mb * 1024 * 1024) return `${config.max_upload_mb} MB 이하의 파일을 선택해 주세요.`
  return null
}
