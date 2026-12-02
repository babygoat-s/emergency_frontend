export const RESEARCH_NOTICE =
  '오래된 첨부 매뉴얼을 사용하는 연구용 의사결정 지원 프로토타입입니다. 의료 전문가 검증 전 실제 응급상황에 사용하지 마세요. 실제 출동 판단은 담당자 확인이 필요합니다.'

export function isResearchNotice(text) {
  return /오래된.*매뉴얼|의료 전문가 검증 전|과거 원문의 연구용|연구용 의사결정 지원/.test(text)
}
