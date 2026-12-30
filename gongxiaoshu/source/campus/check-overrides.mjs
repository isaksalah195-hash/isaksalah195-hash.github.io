// Validate the review JSON without modifying the project, scene, GLB, or upstream OSM.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const read = path => JSON.parse(readFileSync(path, "utf8").replace(/^\uFEFF/,""));
const snapshot = read(new URL("./sxit-index.json", import.meta.url));
const config = read(process.argv.slice(2).find(arg=>arg!=="--details") || fileURLToPath(new URL("./sxit-overrides.json", import.meta.url)));
const positive = v => Number.isFinite(v) && v > 0;
const text = v => typeof v === "string" && v.trim().length > 0;
const problems = [];
const review = [];
if (!config.buildings || typeof config.buildings !== "object" || Array.isArray(config.buildings)) {
  throw new Error("缺少以 way/<id> 为键的 buildings 对象");
}
if (config.version !== 1 || config.sourceSnapshot !== snapshot.sourceSnapshot) {
  problems.push("配置版本或数据快照与 SXIT 索引不匹配，请先复核 OSM ID");
}
for (const [id, line] of Object.entries(config.buildings)) {
  if (!Object.hasOwn(snapshot.ids, id) || !line || line.assetId !== snapshot.ids[id]) {
    problems.push(id + " 未匹配当前建筑索引");
    continue;
  }
  const {heightM,levels,levelHeightM,evidence,status,displayName} = line;
  const issue = what => problems.push(id + " " + what);
  if (displayName != null && !text(displayName)) issue("名称必须为非空文本");
  const fixed = snapshot.confirmedNames[line.assetId];
  if (fixed && displayName !== fixed) issue("核对已确认名称 " + fixed);
  if (heightM != null && !positive(heightM)) issue("heightM 需为正数，单位为米");
  if (levels != null && !(Number.isInteger(levels) && levels > 0)) issue("levels 需为正整数，仅填地上层数");
  if (levelHeightM != null && !positive(levelHeightM)) issue("levelHeightM 需为正数，单位为米");
  if (levelHeightM != null && levels == null) issue("填写层高时还需填写层数");
  if ((heightM != null || levels != null || levelHeightM != null) && !text(evidence)) issue("请注明资料来源");
  if (!["已核实","[待核实]","[参考估算]"].includes(status)) issue("未知的高度核验状态");
  if (status === "已核实" && !positive(heightM)) issue("没有可核对的总高，不能标为实高已核实");
  const computed = positive(levels) && positive(levelHeightM);
  const direct = positive(heightM);
  review.push({
    osm: id, asset:line.assetId, name:displayName ?? null,
    candidateHeightM:direct ? heightM : computed ? Number((levels*levelHeightM).toFixed(3)) : null,
    basis:direct ? "heightM" : computed ? "levels × levelHeightM" : null,
    heightStatus:direct ? status : computed ? "[参考估算]" : "[待核实]",
    evidence:evidence ?? null,
  });
}
const missingKeys=Object.keys(snapshot.ids).filter(k=>!Object.hasOwn(config.buildings,k));
if (missingKeys.length) problems.push("索引缺项 " + missingKeys.join(", "));
if (problems.length) {
  console.error(problems.join("\n"));
  process.exitCode=1;
} else {
  const summary={
    buildings: review.length, names:review.filter(r=>r.name).length,
    verifiedHeights:review.filter(r=>r.heightStatus==="已核实").length,
    pendingHeights:review.filter(r=>r.heightStatus==="[待核实]").length,
    estimatedHeights:review.filter(r=>r.heightStatus==="[参考估算]").length,
  };
  console.log(JSON.stringify(process.argv.includes("--details") ? {summary,review} : summary,null,2));
}
