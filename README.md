# LichSOMA's Taskbar

작업표시줄에서 창을 전환하고 자주 쓰는 메뉴와 연동 모듈을 엽니다.

## 주요 기능

- 작업표시줄에서 열린 창을 찾고 전환합니다.
- GM과 플레이어가 각자의 스크린에 자주 쓰는 자료를 모아 둡니다.
- 사용자 목록에서 특정 플레이어를 호출해 소리와 알림을 보냅니다.
- 연동 모듈의 버튼과 미확인 알림을 한곳에서 확인합니다.

## 설치 조건

| 버전 | Foundry VTT | 필수 모듈 |
|---|---|---|
| 3.1.0 | 13, 14 | 없음 |

**선택 연동** · Daily Calendar, Speaker Selector

> **기존 퀘스트를 사용 중이라면** 업데이트 전에 월드를 백업하고 필요한 퀘스트를 별도로 기록하세요. 3.1.0부터 내장 퀘스트 화면은 제공하지 않습니다. 기존 월드 데이터는 보존되며 Quest Tracker로 자동 이전되지 않습니다.

## 설치

1. [GitHub 설치용 module.json](https://github.com/LichSOMA/lichsoma-taskbar/releases/latest/download/module.json)의 링크 주소를 복사해 Foundry 모듈 설치 화면의 **Manifest URL**에 붙여 넣고 설치하세요.
2. 수동 설치 시에는 [GitHub 배포 ZIP](https://github.com/LichSOMA/lichsoma-taskbar/releases/download/3.1.0/lichsoma-taskbar.zip)을 풀어 사용자 데이터 폴더에 `Data/modules/lichsoma-taskbar/module.json` 경로가 되도록 배치한 뒤 Foundry를 재시작하세요.
3. 월드의 **게임 설정 → 모듈 관리**에서 **LichSOMA's Taskbar** 항목을 활성화하세요.

## 시작하기

**스크린**을 열고 사이드바의 항목을 끌어 놓으세요. 탭에 이름과 색을 지정하면 장면별로 자료를 정리할 수 있습니다. 플레이어를 부르려면 **사용자** 목록에서 이름을 우클릭하고 **호출**을 선택하세요.

## 관련 문서

[상세 사용법](docs/GUIDE.md) · [3.1.0 변경 이력](CHANGELOG.md)

## AI 제작 안내

> 이 모듈의 코드 작성, 디버깅 및 테스트에 생성형 AI 도구를 활용했습니다.
>
> GitHub에서 독립적으로 배포하는 비공식 모듈입니다. Foundry Gaming LLC의 공식 제품이 아닙니다.

## 라이선스

자체 제작 코드에는 [MIT 라이선스](LICENSE.md)가 적용됩니다. 외부 자료와 별도 자산의 출처 및 이용 조건은 [제삼자 라이선스 및 배포 고지](THIRD_PARTY_NOTICES.md)를 확인하세요.
