# Genre Map

장르 트리에서 출발해 아티스트를 찾아보는 음악 장르 사이트입니다. 지금은 록(Rock) 계열을 중심으로 만들고 있어요.

- **장르 트리** (홈): 장르 이름을 누르면 장르 페이지, 점을 누르면 가지 접기/펼치기
- **장르 페이지**: 하위 장르, 아티스트 목록, 데뷔 연대·나라 필터
- **아티스트 페이지**: 간략 정보와 Spotify · Rate Your Music · Wikipedia · YouTube 링크
- **세계지도**: 다음 단계

## 데이터 채우기

사이트 코드는 건드리지 않고 `data/` 폴더의 두 파일만 고치면 됩니다.

### `data/artists.json`: 아티스트

대괄호 `[ ]` 안에 아티스트를 하나씩 `{ }`로 추가하고, 항목 사이에는 쉼표를 넣어요.

```json
{
  "id": "my-bloody-valentine",
  "name": "My Bloody Valentine",
  "genres": ["shoegaze", "noise-rock"],
  "country": "IE",
  "debut": 1983,
  "summary": "짧은 소개 한두 줄",
  "links": {
    "spotify": "https://open.spotify.com/artist/...",
    "rym": "https://rateyourmusic.com/artist/my-bloody-valentine",
    "wikipedia": "",
    "youtube": ""
  }
}
```

| 항목 | 설명 |
|---|---|
| `id` | 주소에 쓰이는 고유 이름. 영문 소문자와 `-`만 사용 |
| `name` | 화면에 보이는 이름 |
| `genres` | `genres.json`에 있는 장르 `id` 목록. **첫 번째가 대표 장르**예요 |
| `country` | 두 글자 국가 코드 (KR, US, GB, JP, IE, DE …). 나라 이름과 국기는 자동으로 표시돼요 |
| `debut` | 데뷔 연도 (숫자) |
| `summary` | 간략 소개 (선택) |
| `links` | 비워 두면 해당 사이트의 **검색 결과**로 자동 연결돼요 |

`example-band` 항목은 양식 예시라서 실제 데이터를 넣으면 지워 주세요.

### `data/genres.json`: 장르 트리

각 장르는 `id`, `name`, `desc`(설명, 선택), `children`(하위 장르, 선택)로 이루어져 있어요. 록 계열 초안이 들어 있으니 자유롭게 고치고 추가하면 됩니다. 장르 `id`를 바꾸면 그 장르를 쓰는 아티스트의 `genres`도 같이 바꿔야 해요.

## 내 컴퓨터에서 미리 보기

파일을 직접 열면 데이터를 못 불러오니, 이 폴더에서 간단한 서버를 띄워서 봐요.

```bash
python3 -m http.server 8000
# 브라우저에서 http://localhost:8000
```

## 배포 (GitHub Pages)

저장소 **Settings → Pages → Build and deployment**에서 Source를 `Deploy from a branch`, 브랜치를 `main` / `(root)`로 고르면 `https://haeunwookye.github.io/genre-map/` 주소로 열려요.
