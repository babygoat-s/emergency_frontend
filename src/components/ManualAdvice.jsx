import Icon from './Icon'

const emptyMessages = {
  pending: '상담 내용을 바탕으로 조언을 준비하고 있습니다.',
  unavailable: '조언을 불러오지 못했습니다.',
  disabled: 'AI 조언이 꺼져 있습니다.',
  completed: '지금 추가로 확인할 조언이 없습니다.',
}

export default function ManualAdvice({ result, busy }) {
  const advice = (result?.advice || []).slice(0, 2)

  return (
    <section className="questions-section manual-questions" aria-labelledby="advice-title">
      <div className="panel-heading">
        <div className="section-title">
          <Icon name="list" size={17} />
          <h3 id="advice-title">상담 조언</h3>
        </div>
      </div>
      <div className={advice.length ? 'questions-body' : 'symptom-section'}>
        {result?.requires_immediate_operator_review && (
          <div className="manual-safety-alert" role="alert">
            <p>{result.message}</p>
            {(result.safety_alerts || []).map((item) => (
              <blockquote key={item.text}>{item.text}</blockquote>
            ))}
          </div>
        )}
        {advice.length ? (
          <ul className="advice-list">
            {advice.map((item) => (
              <li key={item.field}>
                <div className="advice-heading">
                  <p>{item.text}</p>
                  {item.suspected_symptom && (
                    <span className="advice-suspected-symptom">의심 증상: {item.suspected_symptom}</span>
                  )}
                </div>
                {item.examples?.length > 0 && (
                  <ul className="advice-examples" aria-label="예시 질문">
                    {item.examples.slice(0, 2).map((example) => <li key={example}>{example}</li>)}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <div className="empty-insight" role="status">
            <Icon name="list" size={18} />
            <p>
              {emptyMessages[result?.advice_status] || (busy
                ? emptyMessages.pending
                : '상담 조언이 준비되면 여기에 표시됩니다.')}
            </p>
          </div>
        )}
      </div>
    </section>
  )
}
