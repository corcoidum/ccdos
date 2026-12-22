// 노을 전망실 전용. 이미지와 Blender 프레임을 모두 검사한 뒤 웹 자산을 한꺼번에 갱신한다.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const site = path.resolve(__dirname, "../../site");
const sharp = require(require.resolve("sharp", { paths: [site] }));
const { roles, breaks: frame } = require("./sprites.json");
const input = process.argv[2];
const output = path.join(site, "src/office/studio");
const files = new Map();

async function room(light) {
  const source = path.join(input, light + ".png");
  const { width, height } = await sharp(source).metadata();
  assert(width === 1536 && height === 1024, light);
  // 의자 등받이·책상 옆판과 결재석 앞면만 분리한다. 손과 종이는 상판 위에 남긴다.
  const chair = "M1 2 Q4 -2 10 2 L21 8 Q29 13 30 34 Q31 42 41 41 L57 35 Q64 34 59 41 Q33 59 9 42 Q-1 34 1 2Z";
  const mask = Buffer.from(`<svg width="1536" height="1024" xmlns="http://www.w3.org/2000/svg">
    <path d="${chair}" transform="translate(236 681)"/>
    <path d="${chair}" transform="translate(278 571)"/>
    <path d="${chair}" transform="translate(325 461)"/>
    <path d="M281 707l66 35v47l-66-28Z M323 597l66 35v47l-66-28Z M366 484l66 35v47l-66-28Z"/>
    <path d="M1068 596 Q1140 617 1200 613 L1200 671 L1068 671Z"/>
  </svg>`);
  const foreground = await sharp(source).ensureAlpha().composite([{ input: mask, blend: "dest-in" }]).png().toBuffer();
  for (const scale of [1, 2]) {
    for (const [layer, src] of [["bg", source], ["fg", foreground]]) {
      let data;
      for (let quality = 89; quality >= 74; quality -= 3) {
        data = await sharp(src).resize(768 * scale).webp({ quality, effort: 6, alphaQuality: 100 }).toBuffer();
        if (data.length <= (scale === 1 ? 150000 : 400000)) break;
      }
      assert(data.length <= (scale === 1 ? 150000 : 400000), `${light} ${layer} ${data.length}`);
      files.set(`office-${layer}-${light}@${scale}x.webp`, data);
    }
  }
}

async function actor(role) {
  const { width, height } = frame;
  const count = ["lead", "planner", "gardener"].includes(role) ? 36 : role.startsWith("staff-") ? 28 : 20;
  const tiles = [];
  for (let i = 0; i < count; i++) {
    const file = path.join(input, `${role}-${i}.png`);
    const meta = await sharp(file).metadata();
    assert(meta.width === width && meta.height === height && meta.hasAlpha, file);
    const alpha = await sharp(file).extractChannel(3).raw().toBuffer();
    assert(alpha.includes(255), file);
    assert(!alpha.some((a, j) => a && (j < width || j >= alpha.length - width || j % width === 0 || j % width === width - 1)),
      `${file} 프레임 경계에서 잘림`);
    tiles.push({ input: file, left: i % 4 * width, top: Math.floor(i / 4) * height });
  }
  const sheet = sharp({ create: { width: width * 4, height: height * count / 4, channels: 4, background: "#0000" } });
  const data = await sheet.composite(tiles).webp({ quality: 88, alphaQuality: 100, effort: 6 }).toBuffer();
  assert(data.length < 200000, role);
  files.set(`office-work-${role}.webp`, data);
}

async function main() {
  assert(input && (!process.argv[3] || process.argv[3] === "--actors-only"),
    "node art/office/export-studio.cjs <렌더 폴더> [--actors-only]");
  if (process.argv[3] !== "--actors-only") {
    for (const light of ["day", "evening", "night"]) await room(light);
  }
  for (const role of Object.keys(roles)) await actor(role);
  fs.mkdirSync(output, { recursive: true });
  for (const [name, data] of files) {
    fs.writeFileSync(path.join(output, name), data);
    console.log(name, data.length);
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
