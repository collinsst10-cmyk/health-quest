// 이상용 트레이너 그림은 전부 여기서만 만든다. 지금은 임시 만화 캐릭터(직접 그린 SVG)다.
// ▶ 새 그림이 오면 PICS 에 파일 경로만 넣으면 바뀐다 (gym-worker.js 의 파일 목록에도 추가).
//   check: 운동 완료 화면의 체크하는 모습(상반신, 배경 투명) · face: 말풍선 옆 동그란 얼굴(정사각형)
const PICS = { check: './assets/coach/trainer-check.webp', face: './assets/coach/trainer-face.webp', stern: './assets/coach/trainer-stern.webp', faceStern: './assets/coach/trainer-face-stern.webp' };
// 체크 그림에서의 자리(그림 폭 1280 기준): 펜 끝에서 체크가 그려지고, 손과 펜은 체크 표시 위로 겹친다
const SPOT = { box: '-40 60 1360 1260', disc: [612, 1078, 172], tick: 'M516 1092l74 78 128-150', hand: '260,870 390,790 470,800 560,930 556,1010 520,1108 470,1100 440,1170 260,1160' };

const HEAD = `<path d="M80 152l30 50 30-50z" fill="#fff"/><path d="M86 122h48v36c-8 14-40 14-48 0z" fill="#c98a5e"/><path d="M78 154l-14 8 22 48 14-14zM142 154l14 8-22 48-14-14z" fill="#3b4049"/>
<path d="M62 78c-9-4-13 4-10 14 2 9 7 14 13 12zM158 78c9-4 13 4 10 14-2 9-7 14-13 12z" fill="#d79a6c"/>
<path d="M62 62c-1 34 1 52 9 64l22 20q17 8 34 0l22-20c8-12 10-30 9-64-6-34-90-34-96 0z" fill="#e3a878"/>
<path d="M63 92c1 16 3 26 8 34l22 20q17 8 34 0l22-20c5-8 7-18 8-34-4 14-10 20-18 20-6-6-14-8-29-8s-23 2-29 8c-8 0-14-6-18-20z" fill="#5b3a28" opacity=".34"/>
<path d="M60 80C50 40 66 14 104 12c10-10 44-4 52 12 12 10 10 36 4 56-3-14-6-22-12-28-22 6-50 2-66-8-8 8-18 16-22 36z" fill="#1c1a1b"/><path d="M84 34c14-12 34-14 54-6" fill="none" stroke="#4a4446" stroke-width="4" stroke-linecap="round"/>
<path d="M72 74l27 5v6l-28-4zM148 74l-27 5v6l28-4z" fill="#1c1a1b"/><path d="M76 91q10-7 21 1-10 6-21-1zM144 91q-10-7-21 1 10 6 21-1z" fill="#fff"/><circle cx="88" cy="90.500" r="3.700" fill="#2a1a12"/><circle cx="132" cy="90.500" r="3.700" fill="#2a1a12"/>
<path d="M75 90q11-7 23 2M145 90q-11-7-23 2" fill="none" stroke="#1c1a1b" stroke-width="2.600" stroke-linecap="round"/><path d="M107 86l-4 22q7 5 14 0" fill="none" stroke="#b87548" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`;
const BODY = '<path d="M4 230C6 186 34 168 78 156h64c44 12 72 30 74 74z" fill="#2b2f36"/>';
const ZIP = '<path d="M110 202v28" stroke="#c9ced6" stroke-width="3"/><path d="M34 190l22 8" stroke="#e51e2a" stroke-width="6" stroke-linecap="round"/>';
const FIRM = '<path d="M95 125q16 4 30-3" fill="none" stroke="#6e2f22" stroke-width="3.600" stroke-linecap="round"/>';
const SMIRK = '<path d="M93 122q16 9 34-4" fill="none" stroke="#6e2f22" stroke-width="3.800" stroke-linecap="round"/>';

/** 말풍선 옆 동그란 얼굴 (stern: 따끔하게 말할 때) */
export const face = (stern = false) => `<span class="co-face" aria-hidden="true">${PICS.face ? `<img src="${stern ? PICS.faceStern : PICS.face}" alt="">`
  : `<svg viewBox="30 0 160 160"><circle cx="110" cy="80" r="80" fill="#e51e2a"/><svg x="30" y="0" width="160" height="160" viewBox="8 -4 204 204" style="border-radius:50%">${BODY}${HEAD}${FIRM}</svg></svg>`}</span>`;

/** 그림 파일로 만든 체크 장면: 그림 → 빨간 원과 체크 → 손과 펜(같은 그림을 오려 위에 한 번 더) */
const picArt = () => `<div class="rs-tr pic" aria-hidden="true"><svg viewBox="${SPOT.box}">
  <defs><clipPath id="rs-tr-h"><polygon points="${SPOT.hand}"/></clipPath></defs>
  <circle cx="640" cy="720" r="600" fill="#ffe9ea"/><image href="${PICS.check}" width="1280" height="1707"/>
  <circle class="disc" cx="${SPOT.disc[0]}" cy="${SPOT.disc[1]}" r="${SPOT.disc[2]}" fill="#e51e2a" stroke="#fff" stroke-width="14"/><path class="tick" d="${SPOT.tick}" fill="none" stroke="#fff" stroke-width="40" stroke-linecap="round" stroke-linejoin="round" pathLength="1"/>
  <image href="${PICS.check}" width="1280" height="1707" clip-path="url(#rs-tr-h)"/></svg></div>`;

/** 따끔하게 말하는 날: 팔짱 낀 모습. 끝낸 것은 인정하므로 체크는 옆에 찍어 준다 */
const sternArt = () => `<div class="rs-tr pic" aria-hidden="true"><svg viewBox="${SPOT.box}"><circle cx="640" cy="720" r="600" fill="#ffe9ea"/><image href="${PICS.stern}" width="1280" height="1707"/>
  <circle class="disc" cx="1090" cy="1130" r="150" fill="#e51e2a" stroke="#fff" stroke-width="14"/><path class="tick" d="M1018 1136l54 54 98-112" fill="none" stroke="#fff" stroke-width="36" stroke-linecap="round" stroke-linejoin="round" pathLength="1"/></svg></div>`;

/** 운동 완료 화면: 트레이너가 펜으로 직접 체크해 준다 */
export const checkArt = (stern = false) => (stern && PICS.stern ? sternArt() : PICS.check ? picArt() : `<div class="rs-tr" aria-hidden="true"><svg viewBox="0 0 300 200">
  <defs><clipPath id="rs-tr-c"><path d="M0 0h300v200H0z"/></clipPath></defs>
  <g clip-path="url(#rs-tr-c)"><circle cx="118" cy="112" r="88" fill="#ffe1e3"/><g class="man" transform="translate(12 -2) scale(.96)">${BODY}${HEAD}${SMIRK}${ZIP}</g></g>
  <circle class="disc" cx="222" cy="70" r="46" fill="#e51e2a"/><path class="tick" d="M200 71l16 16 29-32" fill="none" stroke="#fff" stroke-width="10" stroke-linecap="round" stroke-linejoin="round" pathLength="1"/>
  <g clip-path="url(#rs-tr-c)"><g transform="translate(-14)"><g class="hand"><path d="M259 55l15 40" stroke="#17191d" stroke-width="8" stroke-linecap="round"/><path d="M259 55l3 8" stroke="#fff" stroke-width="4" stroke-linecap="round"/><path d="M262 118l32 2-4 100h-104z" fill="#2b2f36"/><path d="M259 112h38v14h-39z" fill="#e51e2a"/><path d="M260 92c0-8 8-12 16-11l14 3c7 2 10 8 9 15l-3 15h-32c-4-6-5-14-4-22z" fill="#e3a878"/><path d="M262 92h20M262 101h19" stroke="#b87548" stroke-width="2.500" stroke-linecap="round"/></g></g></g>
</svg></div>`);
