const fs = require("fs");
const https = require("https");
const path = require("path");

const generate = require("./generate-automata");
const types = require("./types");

const version = "18.0.0";
const sources = [
  ["auxiliary/GraphemeBreakProperty.txt", (property) => types[property]],
  [
    "DerivedCoreProperties.txt",
    (property, value) => (property === "InCB" ? types["InCB_" + value] : 0),
  ],
  [
    "emoji/emoji-data.txt",
    (property) => (property === "Extended_Pictographic" ? types[property] : 0),
  ],
];

function download(file) {
  return new Promise((resolve, reject) => {
    https
      .get(
        `https://www.unicode.org/Public/${version}/ucd/${file}`,
        (response) => {
          if (response.statusCode !== 200) {
            response.resume();
            reject(new Error(`${file} returned HTTP ${response.statusCode}`));
            return;
          }
          response.setEncoding("utf8");
          let text = "";
          response.on("data", (chunk) => {
            text += chunk;
          });
          response.on("end", () => resolve(text));
          response.on("error", reject);
        }
      )
      .on("error", reject);
  });
}

function readRanges(text, maskFor) {
  return text.split(/\r?\n/).flatMap((line) => {
    const body = line.split("#", 1)[0].trim();
    if (!body) return [];
    const [range, property, value] = body
      .split(";")
      .map((field) => field.trim());
    const mask = maskFor(property, value);
    if (mask === undefined)
      throw new Error(`Unknown Unicode property in ${body}`);
    if (mask === 0) return [];
    const [start, end = start] = range
      .split("..")
      .map((code) => Number.parseInt(code, 16));
    return [[start, end, mask]];
  });
}

async function main() {
  const local = process.argv[2];
  const ranges = (
    await Promise.all(
      sources.map(async ([file, maskFor]) => {
        const text = local
          ? fs.readFileSync(path.join(local, file), "utf8")
          : await download(file);
        const ranges = readRanges(text, maskFor);
        if (!ranges.length)
          throw new Error(`No Unicode properties found in ${file}`);
        return ranges;
      })
    )
  ).flat();
  generate(ranges);
  fs.writeFileSync(
    path.join(__dirname, "unicode-properties.json"),
    JSON.stringify(ranges) + "\n"
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
