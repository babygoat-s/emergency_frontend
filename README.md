# 일링구 프런트엔드

[일링구 운영 사이트](https://ilingu.vercel.app/)는 119 신고 음성의 전사, 화자와 증상 확인, 상담 조언을 제공하는 연구용 웹 대시보드입니다. Vite와 React로 만들었으며, 형제 저장소 `emergency_backend`의 FastAPI에 연결합니다. 운영에서는 Google 계정으로 로그인합니다.

## 사용 흐름

1. 음성 파일을 끌어 놓거나 선택해 미리 듣고 분석합니다. 실시간 입력은 **마이크** 또는 **PC·통화 오디오**를 선택합니다. PC 입력은 공유한 소리만 사용합니다. 화면은 한국어 분석을 요청합니다.
2. 전사와 시간 구간을 먼저 표시하고, 화자와 증상은 도착하는 대로 갱신합니다. 화자는 접수 담당자, 신고자, 화자 미확인으로 표시합니다.
3. **상담 조언**은 대화에서 다음에 확인할 내용을 최대 2개 표시합니다. 조언당 매뉴얼에서 찾은 예시 질문은 0~2개입니다. 원본 KoELECTRA의 추정으로 선택한 조언에는 `의심 증상`을 표시합니다.
4. AI 기능이 켜져 있으면 녹음 종료 후 최종 전사로 상담 요약을 표시합니다. 상담 조언은 요약과 별도로 처리합니다. **결과 다운로드**는 전사와 표시 가능한 분석 결과를 UTF-8 `.txt`로 저장합니다.

증상 카드는 화면용 KoELECTRA가 분류한 고열, 구토·오심, 두통, 복통, 어지러움, 열상, 전신쇠약, 호흡곤란을 표시합니다. 가상 신고 예시로 화면을 확인할 수 있고, 테마는 라이트·다크·시스템 중에서 선택합니다. 첨부 매뉴얼은 의료 전문가의 현행 지침 검증 전까지 실제 응급상황에 사용하지 마세요.

## 음성 처리와 저장

| 항목 | 처리와 보관 |
| --- | --- |
| 파일 업로드 | WAV, MP3, M4A, WebM, OGG, MP4를 지원합니다. 원본 파일은 분석 시 백엔드로 전송하며 서버의 용량과 길이 제한을 적용합니다. |
| 실시간 녹음 | AudioWorklet에서 16 kHz 모노 PCM16 little-endian으로 변환해 WebSocket으로 전송합니다. 녹음이 끝나면 같은 형식의 WAV를 브라우저 메모리에 만들어 미리 재생합니다. |
| 분석 결과 | 현재 탭의 메모리에 유지합니다. 새로고침 전에 필요한 텍스트 결과를 직접 다운로드합니다. |
| 상담원 음성 샘플 | 서버에서 발화 길이와 일관성을 검증한 후 원시 PCM을 브라우저 IndexedDB에 저장합니다. 같은 사이트·브라우저·Google 계정에서 다시 사용합니다. |

음성을 서버에서 처리하는 동안 파일 업로드 파서가 임시 파일을 사용할 수 있으며, 요청이 끝나면 닫습니다. 통화 원음과 전사를 보관하는 서버 기록 DB는 없습니다. 운영 LLM은 Cloud Run 인스턴스의 Ollama에서 실행합니다. 샘플은 화자 분류용 참조 벡터를 만드는 데 사용하며, 전사와 LLM 입력에서 제외합니다.

### 상담원 음성 등록

**실시간 녹음 → 상담원 음성 등록**에서 안내 문장 세 개를 읽고 **샘플 저장**을 누릅니다. 정상 저장된 샘플은 화자 모델을 지원하는 실시간 세션 시작 시 자동 적용됩니다. **음성 삭제**로 등록 샘플을 지울 수 있습니다. 사이트 주소가 바뀌면 새 주소에서 다시 등록합니다.

백엔드는 VAD로 발화 구간을 찾고, Wav2Vec2 분류 점수와 등록 샘플의 특징 벡터 유사도를 이용해 화자 역할을 정합니다. Mission 2의 검증 정확도 91.66%는 사전에 분리한 발화의 이진 분류 결과입니다. [Mission 2의 모델 구조·비교 실험과 현재 서비스의 차이](https://github.com/babygoat-s/emergency_backend/blob/main/docs/IMPLEMENTATION_PRESENTATION.md#mission-2--화자-역할-분류)

## 로컬 실행

백엔드 저장소에서 `.\run.ps1`을 실행하고, 프런트엔드 저장소에서 다음 명령을 실행합니다.

```powershell
npm ci
npm run dev
```

<http://localhost:5173>에서 접속합니다. Vite는 `/api`의 HTTP와 WebSocket을 기본 백엔드 `http://127.0.0.1:8000`으로 프록시합니다. 백엔드 없이 화면만 확인하려면 `npm run dev:mock`을 실행합니다. `?scenario=empty`로 결과가 없는 화면을 시험할 수 있습니다. 실시간 WebSocket 분석과 상담원 음성 등록은 실제 백엔드에서 확인합니다.

## API와 운영 설정

| 기능 | 메서드와 경로 |
| --- | --- |
| 로그인 검증 | `GET /api/v1/auth/session` |
| 서버 상태와 기능 설정 | `GET /api/v1/health`, `GET /api/v1/analysis/config` |
| 파일 분석 | `POST /api/v1/analysis/file` |
| 가상 사례 | `GET /api/v1/analysis/example` |
| 실시간 분석 | `WS /api/v1/analysis/realtime` |

실시간 전송은 `start → ready → PCM binary → finish → finished` 순서입니다. 등록된 상담원 샘플이 있으면 `ready` 전에 샘플을 교환합니다. 전사·증상·분석 이벤트는 따로 갱신되고, 화면은 각각의 순번과 전사 버전을 확인합니다. 백엔드 계약은 `docs/API.md`를 참고하세요.

서버의 개인정보 처리 설정을 확인한 후 분석을 시작합니다. 입력 오류와 연결 실패는 사용자용 안내 문구로 표시합니다.

- 로컬 프록시 대상은 `API_PROXY_TARGET`, `BE_API_BASE_URL`, `http://127.0.0.1:8000` 순서로 결정됩니다.
- Vercel은 `BE_API_BASE_URL`에 Cloud Run HTTPS origin을, `GOOGLE_CLIENT_ID`에 백엔드와 동일한 Google 웹 클라이언트 ID를 사용합니다. 각각 `VITE_API_BASE_URL`, `VITE_GOOGLE_OAUTH_CLIENT_ID`가 설정돼 있으면 해당 값이 우선합니다.
- 주소를 변경할 때는 Vercel 운영 도메인, Cloud Run의 `CORS_ORIGINS`, Google OAuth의 승인된 JavaScript 원본을 함께 갱신합니다. 현재 운영 원본은 `https://ilingu.vercel.app`입니다.
- 마이크는 HTTPS 또는 localhost에서 사용할 수 있습니다. 프런트엔드 빌드에는 공개 웹 클라이언트 ID만 넣고 비밀키는 백엔드에서 관리합니다.

## 검증

```powershell
npm test
npm run lint
npm run build
```

주요 구현은 `src/App.jsx`, `src/audio/realtime.js`, `src/components/Results.jsx`, `src/components/ManualAdvice.jsx`, `src/lib/operator-voice-storage.js`에 있습니다.
