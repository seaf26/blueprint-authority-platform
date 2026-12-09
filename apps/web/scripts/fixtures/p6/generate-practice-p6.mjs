// Generates practice Primavera P6 exports for local testing (no real P6 needed).
// Run: node scripts/fixtures/p6/generate-practice-p6.mjs  (writes next to this file)
// Files: practice-villa.xer (~30 activities), practice-villa.xml (same programme as P6 XML),
//        practice-tower.xer (~500 activities, with a contract deadline that is missed -> negative float).
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const here = (name) => fileURLToPath(new URL(name, import.meta.url));
const HOURS = 8;

/* Working calendar: Saturday-Thursday, Friday off (Egypt). Day index 0 = project start. */
function calendarDate(start, workingIndex) {
  const date = new Date(`${start}T00:00:00Z`);
  let remaining = workingIndex;
  while (date.getUTCDay() === 5) date.setUTCDate(date.getUTCDate() + 1);
  while (remaining > 0) {
    date.setUTCDate(date.getUTCDate() + 1);
    if (date.getUTCDay() !== 5) remaining--;
  }
  return date.toISOString().slice(0, 10);
}

/** Simple CPM: links are {pred, succ, type: "FS"|"SS", lag}. Returns early/late in working days. */
function schedule(activities, links, deadlineShift = 0) {
  const byId = new Map(activities.map((activity) => [activity.id, activity]));
  const preds = new Map(activities.map((activity) => [activity.id, []]));
  const succs = new Map(activities.map((activity) => [activity.id, []]));
  for (const link of links) { preds.get(link.succ).push(link); succs.get(link.pred).push(link); }
  const order = [];
  const seen = new Set();
  const visit = (id) => { if (seen.has(id)) return; seen.add(id); for (const link of preds.get(id)) visit(link.pred); order.push(id); };
  for (const activity of activities) visit(activity.id);
  for (const id of order) {
    const activity = byId.get(id);
    let es = 0;
    for (const link of preds.get(id)) {
      const pred = byId.get(link.pred);
      es = Math.max(es, link.type === "SS" ? pred.es + link.lag : pred.ef + link.lag);
    }
    activity.es = es;
    activity.ef = es + activity.days;
  }
  const projectFinish = Math.max(...activities.map((activity) => activity.ef)) - deadlineShift;
  for (const id of [...order].reverse()) {
    const activity = byId.get(id);
    let lf = projectFinish;
    for (const link of succs.get(id)) {
      const succ = byId.get(link.succ);
      lf = Math.min(lf, link.type === "SS" ? succ.ls - link.lag + activity.days : succ.ls - link.lag);
    }
    activity.lf = lf;
    activity.ls = lf - activity.days;
    activity.float = activity.ls - activity.es;
  }
}

function dates(start, activity) {
  const first = calendarDate(start, activity.es);
  const last = activity.days === 0 ? first : calendarDate(start, activity.ef - 1);
  return { start: `${first} 08:00`, end: `${last} ${activity.days === 0 ? "08:00" : "17:00"}` };
}

/* ---------------- villa programme ---------------- */

const DISCIPLINES = ["Civil", "Structural", "Architectural", "Mechanical", "Electrical"];

function villa() {
  const wbs = ["Preliminaries", "Substructure", "Superstructure", "MEP", "Finishes", "Handover"];
  const rows = [
    ["A1000", "تسليم الموقع (Site handover)", 0, "Preliminaries", "Civil", "mile"],
    ["A1010", "Site mobilisation and hoarding", 5, "Preliminaries", "Civil"],
    ["A1020", "Setting out and survey", 2, "Preliminaries", "Civil"],
    ["A1030", "Excavation to foundation level", 6, "Substructure", "Civil"],
    ["A1040", "Plain concrete blinding", 2, "Substructure", "Structural"],
    ["A1050", "Isolated footings and tie beams", 10, "Substructure", "Structural"],
    ["A1060", "Bitumen waterproofing to foundations", 3, "Substructure", "Civil"],
    ["A1070", "Backfilling and compaction", 4, "Substructure", "Civil"],
    ["A1080", "Ground floor columns", 6, "Superstructure", "Structural"],
    ["A1090", "Ground floor slab", 8, "Superstructure", "Structural"],
    ["A1100", "First floor columns", 6, "Superstructure", "Structural"],
    ["A1110", "First floor slab", 8, "Superstructure", "Structural"],
    ["A1120", "Roof parapet and stair core", 5, "Superstructure", "Structural"],
    ["A1125", "Structure complete", 0, "Superstructure", "Structural", "finmile"],
    ["A1130", "Blockwork ground floor", 10, "Superstructure", "Architectural"],
    ["A1140", "Blockwork first floor", 10, "Superstructure", "Architectural"],
    ["A1150", "Plumbing first fix", 8, "MEP", "Mechanical"],
    ["A1160", "Electrical conduits first fix", 8, "MEP", "Electrical"],
    ["A1170", "Air conditioning ducting", 7, "MEP", "Mechanical"],
    ["A1180", "Internal plaster", 14, "Finishes", "Architectural"],
    ["A1190", "Roof waterproofing and insulation", 5, "Finishes", "Civil"],
    ["A1200", "Floor tiling", 12, "Finishes", "Architectural"],
    ["A1210", "External cladding (stone)", 15, "Finishes", "Architectural"],
    ["A1220", "Doors and windows installation", 6, "Finishes", "Architectural"],
    ["A1230", "Plumbing second fix and sanitary ware", 5, "MEP", "Mechanical"],
    ["A1240", "Electrical second fix and fittings", 5, "MEP", "Electrical"],
    ["A1250", "Painting", 10, "Finishes", "Architectural"],
    ["A1260", "Testing and commissioning", 4, "MEP", "Electrical"],
    ["A1270", "Snagging and cleaning", 4, "Handover", "Architectural"],
    ["A1280", "Practical completion", 0, "Handover", "Architectural", "finmile"],
  ];
  const activities = rows.map(([id, name, days, wbsName, discipline, kind]) => ({ id, name, days, wbs: wbsName, discipline, kind: kind ?? "task", resources: [] }));
  const fs = (pred, succ, lag = 0) => ({ pred, succ, type: "FS", lag });
  const ss = (pred, succ, lag) => ({ pred, succ, type: "SS", lag });
  const links = [
    fs("A1000", "A1010"), fs("A1010", "A1020"), fs("A1020", "A1030"), fs("A1030", "A1040"), fs("A1040", "A1050"),
    fs("A1050", "A1060"), fs("A1060", "A1070"), fs("A1070", "A1080"), fs("A1080", "A1090"), fs("A1090", "A1100", 7),
    fs("A1100", "A1110"), fs("A1110", "A1120", 7), fs("A1120", "A1125"), fs("A1090", "A1130", 7), fs("A1110", "A1140", 7),
    ss("A1130", "A1150", 3), ss("A1130", "A1160", 3), fs("A1140", "A1170"), fs("A1150", "A1180"), fs("A1160", "A1180"),
    fs("A1170", "A1180"), fs("A1125", "A1190"), fs("A1180", "A1200"), fs("A1140", "A1210"), fs("A1180", "A1220"),
    fs("A1200", "A1230"), fs("A1200", "A1240"), fs("A1220", "A1250"), fs("A1230", "A1250"), fs("A1240", "A1250"),
    fs("A1190", "A1250"), fs("A1210", "A1270"), fs("A1250", "A1260"), fs("A1260", "A1270"), fs("A1270", "A1280"),
  ];
  const crew = { Civil: "Civil works crew", Structural: "Concrete crew", Architectural: "Finishing crew", Mechanical: "Plumbing subcontractor", Electrical: "Electrical subcontractor" };
  for (const activity of activities) if (activity.days > 0) activity.resources = [crew[activity.discipline]];
  activities.find((activity) => activity.id === "A1050").resources.push("Tower crane");
  schedule(activities, links);
  return { code: "VILLA-NC-01", name: "Practice villa - New Cairo", start: "2027-01-02", wbs, activities, links };
}

/* ---------------- tower programme (~500 activities) ---------------- */

function tower() {
  const wbs = ["Preliminaries", "Substructure"];
  const activities = [];
  const links = [];
  const add = (id, name, days, wbsName, discipline, kind = "task", resources = []) => { activities.push({ id, name, days, wbs: wbsName, discipline, kind, resources }); return id; };
  const fs = (pred, succ, lag = 0) => links.push({ pred, succ, type: "FS", lag });
  const ss = (pred, succ, lag) => links.push({ pred, succ, type: "SS", lag });

  let previous = add("T0000", "Site handover", 0, "Preliminaries", "Civil", "mile");
  for (const [index, [name, days]] of [["Mobilisation", 10], ["Dewatering", 15], ["Shoring and piling", 30], ["Excavation", 20], ["Raft foundation", 18], ["Basement walls", 15], ["Basement slab", 10]].entries()) {
    const id = add(`T00${String(index + 1).padStart(2, "0")}0`, name, days, index < 2 ? "Preliminaries" : "Substructure", index < 2 ? "Civil" : "Structural", "task", ["Main contractor crew"]);
    fs(previous, id);
    previous = id;
  }
  const floorTasks = [
    ["Columns and core walls", 5, "Structural", "Concrete crew"], ["Slab formwork and rebar", 6, "Structural", "Concrete crew"], ["Slab concrete pour", 1, "Structural", "Concrete pump"],
    ["Blockwork", 8, "Architectural", "Masonry crew"], ["Plumbing first fix", 5, "Mechanical", "Plumbing subcontractor"], ["Electrical first fix", 5, "Electrical", "Electrical subcontractor"],
    ["HVAC ducting", 6, "Mechanical", "HVAC subcontractor"], ["Fire fighting pipework", 4, "Mechanical", "Fire subcontractor"], ["Internal plaster", 8, "Architectural", "Finishing crew"],
    ["Screed and waterproofing", 4, "Civil", "Finishing crew"], ["Floor tiling", 7, "Architectural", "Finishing crew"], ["Ceiling works", 5, "Architectural", "Finishing crew"],
    ["Doors and joinery", 4, "Architectural", "Joinery subcontractor"], ["Plumbing second fix", 3, "Mechanical", "Plumbing subcontractor"], ["Electrical second fix", 3, "Electrical", "Electrical subcontractor"],
    ["Painting", 6, "Architectural", "Finishing crew"], ["HVAC units and grilles", 3, "Mechanical", "HVAC subcontractor"], ["Floor testing", 2, "Electrical", "Commissioning team"],
    ["Floor snagging", 2, "Architectural", "Finishing crew"], ["Floor cleaning", 1, "Civil", "Main contractor crew"],
  ];
  let previousSlab = previous;
  const floorEnds = [];
  for (let floor = 1; floor <= 24; floor++) {
    const floorWbs = `Floor ${String(floor).padStart(2, "0")}`;
    wbs.push(floorWbs);
    const ids = floorTasks.map(([name, days, discipline, crew], index) => add(`F${String(floor).padStart(2, "0")}-${String((index + 1) * 10).padStart(3, "0")}`, `${floorWbs} ${name}`, days, floorWbs, discipline, "task", [crew]));
    fs(previousSlab, ids[0]);
    fs(ids[0], ids[1]); fs(ids[1], ids[2]);
    fs(ids[2], ids[3], 7);
    ss(ids[3], ids[4], 3); ss(ids[3], ids[5], 3); fs(ids[3], ids[6]); fs(ids[3], ids[7]);
    for (const first of [4, 5, 6, 7]) fs(ids[first], ids[8]);
    fs(ids[8], ids[9]); fs(ids[9], ids[10]); fs(ids[8], ids[11]); fs(ids[10], ids[12]); fs(ids[11], ids[12]);
    fs(ids[12], ids[13]); fs(ids[12], ids[14]); fs(ids[13], ids[15]); fs(ids[14], ids[15]); fs(ids[15], ids[16]);
    fs(ids[16], ids[17]); fs(ids[17], ids[18]); fs(ids[18], ids[19]);
    previousSlab = ids[2];
    floorEnds.push(ids[19]);
  }
  wbs.push("Roof and facade", "Handover");
  const roof = add("R0010", "Roof structure", 8, "Roof and facade", "Structural", "task", ["Concrete crew"]);
  fs(previousSlab, roof);
  const roofWp = add("R0020", "Roof waterproofing", 6, "Roof and facade", "Civil", "task", ["Finishing crew"]);
  fs(roof, roofWp);
  const facade = add("R0030", "Curtain wall facade", 60, "Roof and facade", "Architectural", "task", ["Facade subcontractor"]);
  ss("F12-030", facade, 0);
  const lifts = add("R0040", "Lift installation", 45, "Roof and facade", "Mechanical", "task", ["Lift subcontractor"]);
  fs(roof, lifts);
  // Deliberate open end: landscaping has no successor (should be flagged).
  const landscape = add("R0050", "External landscaping", 20, "Roof and facade", "Civil", "task", ["Landscape subcontractor"]);
  fs(roofWp, landscape);
  const commissioning = add("H0010", "Building testing and commissioning", 15, "Handover", "Electrical", "task", ["Commissioning team"]);
  for (const end of floorEnds) fs(end, commissioning);
  fs(facade, commissioning); fs(lifts, commissioning); fs(roofWp, commissioning);
  const authority = add("H0020", "Civil defence and authority approvals", 10, "Handover", "Civil");
  fs(commissioning, authority);
  const completion = add("H0030", "Practical completion", 0, "Handover", "Architectural", "finmile");
  fs(authority, completion);
  schedule(activities, links, 10); // contract date is 10 working days earlier than the planned finish
  return { code: "TOWER-NAC-07", name: "Practice tower - New Administrative Capital", start: "2027-03-06", wbs, activities, links, externalLink: { pred: "OTHER-999", succ: "T00010" } };
}

/* ---------------- writers ---------------- */

const TYPE = { task: "TT_Task", mile: "TT_Mile", finmile: "TT_FinMile" };

function xer(programme, ids) {
  const lines = [];
  const table = (name, fields, rows) => {
    lines.push(`%T\t${name}`, `%F\t${fields.join("\t")}`);
    for (const row of rows) lines.push(`%R\t${fields.map((field) => row[field] ?? "").join("\t")}`);
  };
  lines.push(["ERMHDR", "19.12", "2026-12-07", "Project", "PRACTICE", "practice", "dbxDatabaseNoName", "Project Management", "EGP"].join("\t"));
  table("CURRTYPE", ["curr_id", "curr_short_name", "curr_symbol"], [{ curr_id: 1, curr_short_name: "EGP", curr_symbol: "E£" }]);
  table("CALENDAR", ["clndr_id", "default_flag", "clndr_name", "day_hr_cnt", "week_hr_cnt", "clndr_type"], [
    { clndr_id: 501, default_flag: "Y", clndr_name: "Egypt 6-day (Sat-Thu)", day_hr_cnt: 8, week_hr_cnt: 48, clndr_type: "CA_Base" },
  ]);
  table("PROJECT", ["proj_id", "proj_short_name", "export_flag", "plan_start_date", "clndr_id", "last_recalc_date"], [
    { proj_id: ids.project, proj_short_name: programme.code, export_flag: "Y", plan_start_date: `${programme.start} 08:00`, clndr_id: 501, last_recalc_date: `${programme.start} 08:00` },
  ]);
  const wbsIds = new Map(programme.wbs.map((name, index) => [name, 9000 + index]));
  table("PROJWBS", ["wbs_id", "proj_id", "seq_num", "proj_node_flag", "wbs_short_name", "wbs_name", "parent_wbs_id"], [
    { wbs_id: 8999, proj_id: ids.project, seq_num: 0, proj_node_flag: "Y", wbs_short_name: programme.code, wbs_name: programme.name, parent_wbs_id: "" },
    ...programme.wbs.map((name, index) => ({ wbs_id: 9000 + index, proj_id: ids.project, seq_num: index + 1, proj_node_flag: "N", wbs_short_name: `W${index + 1}`, wbs_name: name, parent_wbs_id: 8999 })),
  ]);
  const resources = [...new Set(programme.activities.flatMap((activity) => activity.resources))];
  const resourceIds = new Map(resources.map((name, index) => [name, 700 + index]));
  table("RSRC", ["rsrc_id", "rsrc_name", "rsrc_short_name", "rsrc_type"], resources.map((name) => ({ rsrc_id: resourceIds.get(name), rsrc_name: name, rsrc_short_name: name.split(" ").map((word) => word[0]).join("").toUpperCase(), rsrc_type: "RT_Labor" })));
  table("ACTVTYPE", ["actv_code_type_id", "actv_code_type", "proj_id", "actv_code_type_scope"], [{ actv_code_type_id: 41, actv_code_type: "Discipline", proj_id: ids.project, actv_code_type_scope: "AS_Project" }]);
  table("ACTVCODE", ["actv_code_id", "actv_code_type_id", "short_name", "actv_code_name"], DISCIPLINES.map((name, index) => ({ actv_code_id: 60 + index, actv_code_type_id: 41, short_name: name.slice(0, 3).toUpperCase(), actv_code_name: name })));
  const taskIds = new Map(programme.activities.map((activity, index) => [activity.id, ids.firstTask + index]));
  table("TASK", ["task_id", "proj_id", "wbs_id", "clndr_id", "task_code", "task_name", "task_type", "status_code", "duration_type", "target_drtn_hr_cnt", "remain_drtn_hr_cnt", "total_float_hr_cnt", "free_float_hr_cnt", "target_start_date", "target_end_date", "early_start_date", "early_end_date", "late_start_date", "late_end_date", "driving_path_flag"],
    programme.activities.map((activity) => {
      const early = dates(programme.start, activity);
      const late = dates(programme.start, { es: activity.ls, ef: activity.lf, days: activity.days });
      return {
        task_id: taskIds.get(activity.id), proj_id: ids.project, wbs_id: wbsIds.get(activity.wbs), clndr_id: 501, task_code: activity.id, task_name: activity.name,
        task_type: TYPE[activity.kind], status_code: "TK_NotStart", duration_type: "DT_FixedDUR2", target_drtn_hr_cnt: activity.days * HOURS, remain_drtn_hr_cnt: activity.days * HOURS,
        total_float_hr_cnt: activity.float * HOURS, free_float_hr_cnt: 0, target_start_date: early.start, target_end_date: early.end, early_start_date: early.start, early_end_date: early.end,
        late_start_date: late.start, late_end_date: late.end, driving_path_flag: activity.float <= 0 ? "Y" : "N",
      };
    }));
  table("TASKACTV", ["task_id", "actv_code_type_id", "actv_code_id", "proj_id"], programme.activities.map((activity) => ({ task_id: taskIds.get(activity.id), actv_code_type_id: 41, actv_code_id: 60 + DISCIPLINES.indexOf(activity.discipline), proj_id: ids.project })));
  const predRows = programme.links.map((link, index) => ({ task_pred_id: 30000 + index, task_id: taskIds.get(link.succ), pred_task_id: taskIds.get(link.pred), proj_id: ids.project, pred_proj_id: ids.project, pred_type: link.type === "SS" ? "PR_SS" : "PR_FS", lag_hr_cnt: link.lag * HOURS }));
  if (programme.externalLink) predRows.push({ task_pred_id: 39999, task_id: taskIds.get(programme.externalLink.succ), pred_task_id: 999999, proj_id: ids.project, pred_proj_id: 4999, pred_type: "PR_FS", lag_hr_cnt: 0 });
  table("TASKPRED", ["task_pred_id", "task_id", "pred_task_id", "proj_id", "pred_proj_id", "pred_type", "lag_hr_cnt"], predRows);
  let assignment = 50000;
  table("TASKRSRC", ["taskrsrc_id", "task_id", "proj_id", "rsrc_id", "target_qty"], programme.activities.flatMap((activity) => activity.resources.map((name) => ({ taskrsrc_id: assignment++, task_id: taskIds.get(activity.id), proj_id: ids.project, rsrc_id: resourceIds.get(name), target_qty: activity.days * HOURS }))));
  lines.push("%E");
  return `${lines.join("\r\n")}\r\n`;
}

const escapeXml = (value) => String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const XML_TYPE = { task: "Task Dependent", mile: "Start Milestone", finmile: "Finish Milestone" };

function p6Xml(programme) {
  const out = ['<?xml version="1.0" encoding="UTF-8"?>', '<APIBusinessObjects xmlns="http://xmlns.oracle.com/Primavera/P6/V19.12/API/BusinessObjects" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">'];
  const element = (indent, name, fields) => { out.push(`${indent}<${name}>`); for (const [key, value] of Object.entries(fields)) out.push(`${indent}  <${key}>${escapeXml(value)}</${key}>`); out.push(`${indent}</${name}>`); };
  element("  ", "Calendar", { Name: "Egypt 6-day (Sat-Thu)", ObjectId: 501, HoursPerDay: 8, Type: "Global" });
  const resources = [...new Set(programme.activities.flatMap((activity) => activity.resources))];
  for (const [index, name] of resources.entries()) element("  ", "Resource", { Id: `R${index + 1}`, Name: name, ObjectId: 700 + index, ResourceType: "Labor" });
  element("  ", "ActivityCodeType", { Name: "Discipline", ObjectId: 41, Scope: "Project" });
  for (const [index, name] of DISCIPLINES.entries()) element("  ", "ActivityCode", { CodeTypeObjectId: 41, CodeValue: name.slice(0, 3).toUpperCase(), Description: name, ObjectId: 60 + index });
  out.push("  <Project>", `    <Id>${escapeXml(programme.code)}</Id>`, `    <Name>${escapeXml(programme.name)}</Name>`, "    <ObjectId>4001</ObjectId>");
  for (const [index, name] of programme.wbs.entries()) element("    ", "WBS", { Code: `W${index + 1}`, Name: name, ObjectId: 9000 + index, ProjectObjectId: 4001 });
  const objectIds = new Map(programme.activities.map((activity, index) => [activity.id, 20000 + index]));
  for (const activity of programme.activities) {
    const early = dates(programme.start, activity);
    out.push("    <Activity>");
    for (const [key, value] of Object.entries({
      CalendarObjectId: 501, Id: activity.id, Name: activity.name, ObjectId: objectIds.get(activity.id), PlannedDuration: activity.days * HOURS,
      PlannedStartDate: early.start.replace(" ", "T") + ":00", PlannedFinishDate: early.end.replace(" ", "T") + ":00", TotalFloat: activity.float * HOURS,
      Type: XML_TYPE[activity.kind], WBSObjectId: 9000 + programme.wbs.indexOf(activity.wbs),
    })) out.push(`      <${key}>${escapeXml(value)}</${key}>`);
    out.push("      <Code>", "        <TypeObjectId>41</TypeObjectId>", `        <ValueObjectId>${60 + DISCIPLINES.indexOf(activity.discipline)}</ValueObjectId>`, "      </Code>");
    out.push("    </Activity>");
  }
  let assignment = 50000;
  for (const activity of programme.activities) for (const name of activity.resources) element("    ", "ResourceAssignment", { ActivityObjectId: objectIds.get(activity.id), ObjectId: assignment++, ResourceObjectId: 700 + resources.indexOf(name) });
  for (const [index, link] of programme.links.entries()) element("    ", "Relationship", { Lag: link.lag * HOURS, ObjectId: 30000 + index, PredecessorActivityObjectId: objectIds.get(link.pred), SuccessorActivityObjectId: objectIds.get(link.succ), Type: link.type === "SS" ? "Start to Start" : "Finish to Start" });
  out.push("  </Project>", "</APIBusinessObjects>", "");
  return out.join("\n");
}

const villaProgramme = villa();
const towerProgramme = tower();
writeFileSync(here("practice-villa.xer"), xer(villaProgramme, { project: 4001, firstTask: 10000 }), "utf8");
writeFileSync(here("practice-villa.xml"), p6Xml(villaProgramme), "utf8");
writeFileSync(here("practice-tower.xer"), xer(towerProgramme, { project: 4002, firstTask: 20000 }), "utf8");
console.log(`villa: ${villaProgramme.activities.length} activities, tower: ${towerProgramme.activities.length} activities`);
