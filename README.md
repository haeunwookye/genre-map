# Genre Map

장르 트리에서 출발해 아티스트를 찾아보는 음악 장르 사이트입니다. 지금은 록(Rock) 계열을 중심으로 만들고 있어요.

- **장르 트리** (홈): 장르 이름을 누르면 장르 페이지, 점을 누르면 가지 접기/펼치기, 모두 펼치기/접기, 전체 화면
- **장르 페이지**: 하위 장르, 아티스트 목록, 데뷔 연대·나라 필터
- **아티스트 카드**: 목록에서 아티스트를 누르면 카드(사진, 나라, 데뷔, 장르, 멤버, 앨범)가 뜨고, 더보기로 상세 페이지 이동
- **아티스트 페이지**: 간략 정보와 Spotify · Rate Your Music · Wikipedia · YouTube 링크
- **세계지도**: 나라별 아티스트 수를 색으로 표시, 장르 필터, 나라를 누르면 그 나라 아티스트를 장르별로 보기

## 사이트에서 편집하기 (추천)

사이트 상단 **편집** 메뉴에서 아티스트와 장르를 추가·수정·삭제할 수 있어요. 저장하면 `data/` 파일이 저장소에 바로 커밋되고, 공개 사이트에는 1~2분 뒤 반영돼요.

처음 한 번만 **GitHub 토큰**을 연결하면 돼요(편집 화면에 만드는 방법이 나와요).
- 토큰은 `genre-map` 저장소 하나에만, **Contents: Read and write** 권한으로 만들어 주세요.
- 토큰은 그 브라우저에만 보관돼요. 토큰이 없는 사람은 편집 화면을 열어도 저장할 수 없어요.
- 공용 컴퓨터에서는 쓰지 말고, 다 쓰면 "토큰 지우기"를 눌러 주세요.

## 데이터 파일 직접 고치기

편집 화면 대신 `data/` 폴더의 두 파일을 GitHub에서 직접 고쳐도 돼요.

### `data/artists.json`: 아티스트

대괄호 `[ ]` 안에 아티스트를 하나씩 `{ }`로 추가하고, 항목 사이에는 쉼표를 넣어요.

```json
{
  "id": "my-bloody-valentine",
  "name": "My Bloody Valentine",
  "genres": ["shoegaze", "noise-rock"],
  "country": "IE",
  "debut": 1983,
  "image": "https://.../photo.jpg",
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
| `image` | 사진 주소 (선택). 목록에서는 원형으로, 카드를 열면 원본 비율로 보여요. 비워 두면 이름 머리글자 원이 나와요 |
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

### 멤버와 앨범

편집 화면의 아티스트 양식에서 **멤버**(이름, 역할)와 **앨범**(앨범 사진 주소, 앨범 이름, 발매 연도)을 추가할 수 있어요. 둘 다 미리보기 카드와 아티스트 페이지에 표시돼요. 파일로 직접 쓸 때는 이렇게 써요.

```json
"members": [{ "name": "Tyler Joseph", "role": "보컬, 피아노" }],
"albums": [{ "title": "Blurryface", "year": 2015, "image": "https://…jpg" }]
```

## 출처

세계지도 경계 데이터: [Natural Earth](https://www.naturalearthdata.com/) (퍼블릭 도메인), [world-atlas](https://github.com/topojson/world-atlas) (ISC 라이선스)를 국가 코드 기준으로 변환해 `data/world-110m.json`에 넣었어요.

### 여러 장르에 속하는 장르 (바로가기)

장르는 진짜 자리를 한 곳에만 두고, 다른 부모 장르 아래에는 **바로가기**(트리에서 점선 `↗`)로 보여 줄 수 있어요. 편집 화면 → 장르 → "바로가기로도 보여 줄 장르"에서 고르거나, 파일에 직접 이렇게 써요.

```json
{ "id": "new-wave", "name": "New Wave", "alsoUnder": ["electronic-rock"] }
```

바로가기가 걸린 장르 페이지에는 그 장르의 아티스트도 함께 나오고, 아티스트 수는 두 번 세지 않아요.
