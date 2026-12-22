// 오피스 제작 전용. site의 lockfile에 들어 있는 sharp를 사용한다.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const site = path.resolve(__dirname, "../../site");
const sharp = require(require.resolve("sharp", { paths: [site] }));
const source = process.argv[2];
const dest = path.join(site, "src/office/art");

function readAnchors(phase) {
  return JSON.parse(fs.readFileSync(path.join(source, `anchors-${phase}.json`), "utf8"));
}

async function encode(name, scale) {
  const input = sharp(path.join(source, name + ".png"));
  const { width, height, hasAlpha } = await input.metadata();
  assert(width === 2020 && height === 1580 && hasAlpha, name);
  if (scale === 1) input.resize(1010, 790, { kernel: "lanczos2" });
  const limit = scale === 1 ? 150000 : 400000;
  for (let quality = 94; quality >= 80; quality -= 2) {
    const webp = await input.webp({ quality, alphaQuality: 100, effort: 6, smartSubsample: true }).toBuffer();
    if (webp.length <= limit) return webp;
  }
  throw new Error(`${name} @${scale}x exceeds ${limit} bytes`);
}

async function sprites() {
  const { frame, roles, moods } = require("./sprites.json");
  const { width, height, footX, footY } = frame;
  assert(width <= 160 && height <= 220 && footX > 0 && footX < width && footY > 0 && footY < height);
  const files = new Map();
  let total = 0;
  for (const role of Object.keys(roles)) {
    for (const phase of ["day", "evening"]) {
      const frames = [];
      for (const mood of moods) {
        const name = `office-sprite-${role}-${mood}-${phase}`;
        const input = sharp(path.join(source, name + ".png"));
        const meta = await input.metadata();
        assert(meta.width === width && meta.height === height && meta.hasAlpha, name);
        const webp = await input.webp({ quality: 94, alphaQuality: 100, effort: 6, smartSubsample: true }).toBuffer();
        const alpha = await sharp(webp).extractChannel(3).raw().toBuffer();
        assert(alpha.includes(255), `${name} 빈 프레임`);
        const clipped = alpha.some((a, i) => {
          const edge = i < width || i >= alpha.length - width || i % width === 0 || i % width === width - 1;
          return edge && a > 0;
        });
        assert(!clipped, `${name} 프레임 경계에서 잘림`);
        assert(!frames.some((prev) => prev.equals(webp)), `${name} 중복 표정`);
        frames.push(webp);
        files.set(name, webp);
        total += webp.length;
      }
    }
  }
  assert(total <= 600000, `${total} bytes exceeds sprite budget`);
  for (const [name, data] of files) fs.writeFileSync(path.join(dest, name + ".webp"), data);
  console.log(files.size, "sprites,", total, "bytes");
}

async function breaks() {
  const { width, height, columns, rows } = require("./sprites.json").breaks;
  const files = new Map();
  for (const phase of ["day", "evening"]) {
    const row = `office-row-${phase}`;
    files.set(row + ".webp", await encode(row, 2));
    const saucer = sharp(path.join(source, `office-saucer-${phase}.png`));
    const meta = await saucer.metadata();
    assert(meta.width === 88 && meta.height === 80);
    files.set(`office-saucer-${phase}.webp`, await saucer.webp({ quality: 96 }).toBuffer());
    for (const role of ["staff-0", "staff-1", "staff-2", "lead"]) {
      const tiles = [];
      for (let i = 0; i < columns * rows; i++) {
        const input = path.join(source, `${role}-${phase}-${i}.png`);
        const image = sharp(input);
        const meta = await image.metadata();
        assert(meta.width === width && meta.height === height && meta.hasAlpha, input);
        const alpha = await image.extractChannel(3).raw().toBuffer();
        assert(alpha.includes(255), `${input} 빈 프레임`);
        assert(!alpha.some((a, j) => a > 0 && (j < width || j >= alpha.length - width || j % width === 0 || j % width === width - 1)),
          `${input} 프레임 경계에서 잘림`);
        tiles.push({ input, left: (i % columns) * width, top: Math.floor(i / columns) * height });
      }
      const sheet = sharp({ create: { width: width * columns, height: height * rows, channels: 4, background: "#0000" } });
      const webp = await sheet.composite(tiles).webp({ quality: 86, alphaQuality: 100, effort: 6 }).toBuffer();
      assert(webp.length <= 300000, `${role} 동작 한 벌이 300KB를 넘음`);
      files.set(`office-break-${role}-${phase}.webp`, webp);
    }
  }
  for (const [name, data] of files) {
    fs.writeFileSync(path.join(dest, name), data);
    console.log(name, data.length, "bytes");
  }
}

async function room() {
  const anchors = readAnchors("day");
  assert.deepEqual(anchors, readAnchors("evening"));
  const files = new Map();
  for (const layer of ["bg", "fg"]) {
    for (const scale of [1, 2]) {
      let dayAlpha;
      for (const phase of ["day", "evening"]) {
        const name = `office-${layer}-${phase}`;
        const webp = await encode(name, scale);
        const alpha = await sharp(webp).extractChannel(3).raw().toBuffer();
        if (dayAlpha) assert(dayAlpha.equals(alpha), "낮과 저녁의 알파 불일치");
        dayAlpha = alpha;

        const at = ({ x, y }) => alpha[Math.round((y + 100) * scale) * 1010 * scale + Math.round((x - 110) * scale)];
        assert.equal(alpha[0], 0);
        // 유리 6칸 × 2행. 앞가림은 사장 상체를 남기고 책상, 회의 탁자, 화분 선반을 덮는다.
        for (let i = 0; i < 6; i++) {
          const x = 79.5 + (i + 0.5) * 469 / 6;
          for (const z of [116, 182]) assert.equal(at({ x: 560 + (x + 4) * Math.sqrt(3) / 2, y: 150 + (x - 4) / 2 - z }), 0);
        }
        assert.equal(at(anchors.boss), 255);
        assert.equal(at(anchors.sticky), 255);
        assert.equal(at({ x: 790, y: 565 }), 255);
        assert.equal(at(anchors.planner), layer === "bg" ? 255 : 0);
        if (layer === "fg") assert.equal(at({ x: anchors.boss.x, y: anchors.boss.y - 50 }), 0);
        files.set(`${name}@${scale}x.webp`, webp);
      }
    }
  }

  // 검증이 모두 끝나야 기존 산출물을 갱신한다.
  fs.mkdirSync(dest, { recursive: true });
  for (const [name, data] of files) {
    fs.writeFileSync(path.join(dest, name), data);
    console.log(name, data.length, "bytes");
  }
  fs.writeFileSync(path.join(dest, "office-anchors.json"), JSON.stringify(anchors, null, 2) + "\n");
}

const main = process.argv.includes("--sprites") ? sprites : process.argv.includes("--breaks") ? breaks : room;
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
