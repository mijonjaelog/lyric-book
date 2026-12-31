# MIJONJAELOG : LYRIC BOOK

미존재로그의 디지털 가사집 겸 음원 플레이어입니다. 서버와 빌드 과정 없이 GitHub Pages에서 동작합니다.

## 미리보기

`tools/2.미리보기.bat`을 더블클릭하면 브라우저가 열립니다. `index.html`을 직접 더블클릭하면 브라우저 보안 정책 때문에 데이터를 읽지 못합니다.

## GitHub Pages에 올리기

1. GitHub에서 `lyric-book` 저장소를 만듭니다.
2. 이 폴더 **안의 내용 전체**를 저장소 최상위에 올립니다(`.nojekyll` 포함).
3. 저장소 Settings → Pages → Deploy from a branch → `main` / `/(root)`를 고릅니다.
4. 저장소 이름이나 주소가 다르면 `data/site.json`의 `siteUrl`을 고치고 `tools/1.곡 페이지 만들기.bat`을 다시 실행합니다. 이 값은 공유 미리보기 이미지와 주소에만 쓰입니다.

## 새 곡 추가하기

1. 파일을 넣습니다.
   - 커버: `assets/covers/곡.jpg`(정사각형, 1200px 정도). 작은 이미지 `곡-thumb.jpg`(320px)는 선택입니다.
   - 음원: `assets/audio/곡.mp3`
   - 가사: `lyrics/곡.txt` 또는 `lyrics/곡.json`
2. 새 아티스트, 세계관, 앨범이면 `data/artists.json`, `worlds.json`, `albums.json`에 먼저 추가합니다.
3. `data/tracks.json`에서 SOBER 항목을 복사해 값을 바꿉니다. 항목 사이에는 쉼표가 필요합니다.
4. `tools/1.곡 페이지 만들기.bat`을 실행합니다. 공유용 페이지가 생기고, `assets/audio`의 MP3에 남은 태그(제목, 아티스트, 제작 정보, 가사, 표지)를 지우며, 빠진 파일이나 잘못된 id를 알려 줍니다.
5. 미리보기로 확인하고 올립니다.

### tracks.json 항목

| 항목 | 내용 |
|---|---|
| `id`, `slug` | 고유 이름과 주소. 영문 소문자, 숫자, 하이픈만. 공개 후에는 `slug`를 바꾸지 않습니다. |
| `title`, `subtitle`, `shortTitle` | 곡명, 부제, 공유할 때 쓰는 짧은 제목 |
| `artists`, `worlds`, `album` | 각 JSON에 등록한 `id`. `artists`와 `worlds`는 여러 개 가능 |
| `work` | 소속 작품. 없으면 `null`(화면에 표시하지 않음) |
| `trackNumber`, `discNumber` | 앨범 안 순서 |
| `categories` | `CHARACTER THEME`, `WORLD OST`, `ORIGINAL SOUNDTRACK`, `VIRTUAL ARTIST`, `SINGLE`, `ALBUM`, `INSTRUMENTAL` 중 여러 개 |
| `releaseDate`, `addedAt` | `"2027-01-15"` 형식. 발매일이 `null`이면 "미정"으로 표시 |
| `duration` | 실제 음원 길이(초) |
| `audioSrc`, `audioFormat` | 저장소 안 파일 경로 또는 직접 재생되는 파일 주소. 없으면 `null` |
| `externalLinks` | `[{ "label": "YouTube", "url": "https://..." }]` |
| `lyrics`, `lyricsSync` | 가사 파일과 싱크 파일(`.lrc` / `.json`). 싱크가 없으면 `null` |
| `intro` | 곡 소개. 문단마다 한 항목 |
| `explicit` | `true` / `false` |
| `theme` | 페이지 색상, 활자, 질감 |
| `published` | `false`로 두면 목록에서 숨김. 파일 자체는 공개 저장소에 남습니다. |

YouTube, Suno, SoundCloud 등의 감상 페이지 주소는 `audioSrc`가 아니라 `externalLinks`에 넣습니다. YouTube, SoundCloud, Suno, Spotify는 "여기서 열기"로 임베드됩니다. 원하지 않으면 `"embed": false`를 추가합니다.

### 앨범

`albums.json`에 앨범을 하나 추가하고, 수록곡들의 `album`에 같은 id를 넣으면 메인에서 한 앨범으로 묶이고 앨범 전체 재생이 생깁니다. 앨범에 `theme`을 넣으면 수록곡이 물려받습니다.

### 테마

`theme.colors`의 다섯 색(`ground` 배경, `ink` 글자, `paper` 가사 배경, `paperInk` 가사 글자, `accent` 강조)만 정해도 곡 페이지가 완성됩니다. 활자는 `display`(긴 제목은 `maxSize`로 최대 크기 제한), 추가 웹폰트 주소는 `fontUrl`, 필름 그레인은 `"texture": "grain"`입니다. 곡 전용 장식은 `assets/css/themes/곡.css`를 만들어 `css`에 적습니다.

## 가사

`.txt`는 병기 원고를 그대로 씁니다.

```
[Chorus]
Blame it on the liquor,
(술 탓으로 돌려.)
Blame it on the night.
(그날 밤 탓으로 돌려.)
```

원문 바로 아래 줄에 있는, 괄호로 감싼 한국어만 번역으로 읽습니다. 원문 자체가 괄호 한국어 코러스라면 `.json`을 씁니다.

### 싱크 가사

`tools/3.싱크 가사 만들기.bat`을 실행하면 노래를 들으며 시간을 찍는 화면이 열립니다. 각 줄이 들리기 시작할 때 스페이스바를 누르고, 끝나면 **사이트에 저장**을 누릅니다. LRC 파일이 만들어지고 `lyricsSync`도 자동으로 채워집니다. 찍던 내용은 브라우저에 남아 있어 나중에 이어서 할 수 있습니다. 줄 오른쪽의 **추가 / 수정 / 빼기**와 구간 옆의 **구간 빼기**로 가사도 고칠 수 있고, 저장하면 가사 파일에 함께 반영됩니다.

직접 만든 파일을 쓸 때는 `assets/lyrics-sync/곡.lrc`를 넣고 `lyricsSync`에 경로를 적습니다. JSON은 `[{ "time": 12.3, "text": "가사 원문" }]` 또는 `[{ "time": 12.3, "line": 0 }]`(0부터 세는 줄 번호) 형식입니다. 원문과 일치하는 줄에만 시간이 연결됩니다.

## 꾸미기

방문자가 `꾸미기` 단추를 누르면 색, 밝기, 배경, 로고 글꼴, 표지 크기 등을 바꿀 수 있습니다. 처음 누를 때는 사용 설명이 먼저 나오고, `설명 보기`로 다시 볼 수 있습니다. 바꾼 내용과 배경 사진은 그 방문자의 브라우저에만 저장됩니다.

- 기본값은 `assets/js/look.js`의 `BASE`, 색 견본은 `SETS`, 설명 문구는 `STEPS`에 있습니다.
- 재생 바의 파형은 음원을 0.05초마다 잰 실제 소리 크기이고 `data/waves/`에 있습니다. `tools/1.곡 페이지 만들기.bat`이 새 곡과 음원이 바뀐 곡의 파형을 만듭니다. ffmpeg가 필요하며, 파형이 없는 곡은 일반 막대로 보입니다.

## 로고

`assets/logos/`에 로고를 넣고 `data/site.json`의 `logo`에 경로를 적으면 글자 "미존재로그"가 로고로 바뀝니다.

## 용량

GitHub Pages는 사이트 1GB, 월 전송량 100GB가 권장 한도이고 파일 하나는 100MB까지입니다. 음원은 고정 비트레이트(CBR) MP3를 쓰고(가변 비트레이트는 재생 위치를 옮길 때 싱크가 어긋납니다), 공개할 권한이 있는 파일만 올립니다.
