import argparse
import gzip
import json
import re
import shutil
import time
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional
from urllib.request import Request, urlopen


DATA_SOURCE_LIST = [
    f"http://ronnywang-twcompany.s3-website-ap-northeast-1.amazonaws.com/files/{prefix}.json.gz"
    for prefix in [
        "00000000", "10000000", "20000000", "30000000", "40000000",
        "50000000", "60000000", "70000000", "80000000", "90000000",
        "bussiness-00000000", "bussiness-10000000", "bussiness-20000000",
        "bussiness-30000000", "bussiness-40000000", "bussiness-50000000",
        "bussiness-60000000", "bussiness-70000000", "bussiness-80000000",
        "bussiness-90000000",
    ]
]


def download_source(source: str, cache_dir: Path, refresh: bool) -> Path:
    """Cache snapshots locally so interrupted rebuilds can resume safely."""

    cache_dir.mkdir(parents=True, exist_ok=True)
    file_path = cache_dir / source.rsplit("/", 1)[-1]
    if file_path.exists() and file_path.stat().st_size > 0 and not refresh:
        return file_path
    temporary_path = file_path.with_suffix(f"{file_path.suffix}.part")
    temporary_path.unlink(missing_ok=True)
    request = Request(source, headers={"User-Agent": "taiwan-company-network-data-updater/2.0"})
    for attempt in range(3):
        try:
            with urlopen(request, timeout=120) as response, temporary_path.open("wb") as output:
                shutil.copyfileobj(response, output)
            temporary_path.replace(file_path)
            break
        except OSError:
            temporary_path.unlink(missing_ok=True)
            if attempt == 2:
                raise
            time.sleep(2 ** attempt)
    return file_path


def format_tw_date(raw_date: Any) -> Optional[str]:
    """Normalize S3 date objects ({year, month, day}) or YYYYMMDD strings to YYYY-MM-DD."""
    if isinstance(raw_date, dict):
        y = raw_date.get("year")
        m = raw_date.get("month")
        d = raw_date.get("day")
        if y and m and d:
            try:
                return f"{int(y):04d}-{int(m):02d}-{int(d):02d}"
            except (TypeError, ValueError):
                return None
    if isinstance(raw_date, str):
        s = raw_date.strip()
        if re.match(r"^\d{4}-\d{2}-\d{2}$", s):
            return s
        if re.match(r"^\d{8}$", s):
            return f"{s[:4]}-{s[4:6]}-{s[6:]}"
    return None


def normalize_tax_id(line_prefix: str, raw_id: Any) -> str:
    """Zero-pad numeric tax IDs to 8 digits using S3 line prefix when available."""
    candidate = str(line_prefix or "").strip()
    if candidate.isdigit() and len(candidate) == 8:
        return candidate
    raw_str = str(raw_id or "").strip()
    if raw_str.isdigit() and len(raw_str) <= 8:
        return raw_str.zfill(8)
    return raw_str


def extract_business_items(target_json: Dict[str, Any], limit: int = 5) -> List[str]:
    """Extract concise business scope labels from 所營事業資料 or 營業項目."""
    items: List[str] = []
    seen = set()

    raw_list = target_json.get("所營事業資料")
    if isinstance(raw_list, list):
        for entry in raw_list:
            text = ""
            if isinstance(entry, (list, tuple)) and len(entry) >= 2:
                text = str(entry[1] or "").strip()
            elif isinstance(entry, str):
                text = entry.strip()
            text = re.sub(r"^\d+\s*[.、]\s*", "", text)
            text = re.sub(r"[。；;]+$", "", text).strip()
            if not text or "不得經營" in text or "應經許可" in text or "業務外" in text:
                continue
            short = text[:36] + ("…" if len(text) > 36 else "")
            if short not in seen:
                seen.add(short)
                items.append(short)
            if len(items) >= limit:
                return items

    raw_text = target_json.get("營業項目")
    if isinstance(raw_text, str) and raw_text.strip():
        for chunk in re.split(r"[\r\n、；;。]+", raw_text):
            cleaned = re.sub(r"^[A-Z0-9]+\s+", "", chunk.strip())
            cleaned = re.sub(r"^\d+\s*[.、]\s*", "", cleaned).strip()
            if not cleaned or "以下空白" in cleaned or "應遵照" in cleaned:
                continue
            short = cleaned[:36] + ("…" if len(cleaned) > 36 else "")
            if short not in seen:
                seen.add(short)
                items.append(short)
            if len(items) >= limit:
                break

    return items


def parse_s3_line(line: str) -> Optional[Dict[str, Any]]:
    """Parse a single '<tax_id>,<json>' line from OpenFun twcompany S3 snapshot."""
    if not line or "," not in line:
        return None
    line_id, target_string = line.split(",", 1)
    target_json = json.loads(target_string)
    status = target_json.get("公司狀況") or target_json.get("登記現況") or target_json.get("現況")
    name = target_json.get("公司名稱") or target_json.get("商業名稱")
    rep = target_json.get("代表人姓名") or target_json.get("負責人姓名")
    if status != "核准設立" or not name or not rep:
        return None

    return {
        "id": normalize_tax_id(line_id, target_json.get("id")),
        "公司名稱": name,
        "資本總額": target_json.get("資本總額(元)") or target_json.get("資本額(元)") or "0",
        "實收資本額": target_json.get("實收資本額(元)") or "0",
        "代表人姓名": rep,
        "公司所在地": target_json.get("公司所在地") or target_json.get("地址") or "",
        "登記機關": str(target_json.get("登記機關") or "").strip(),
        "設立": format_tw_date(target_json.get("核准設立日期")),
        "變更": format_tw_date(target_json.get("最後核准變更日期") or target_json.get("最近異動日期")),
        "營業項目": extract_business_items(target_json, limit=5),
        "董監事名單": target_json.get("董監事名單") or [],
    }


def read_source_data(sources: Iterable[str], cache_dir: Path, refresh: bool) -> List[Dict[str, Any]]:
    """Download and parse raw company data from all sources."""

    result_list: List[Dict[str, Any]] = []
    for source in sources:
        file_path = download_source(source, cache_dir, refresh)
        print(file_path)
        with gzip.open(file_path, "rt", encoding="utf-8") as fp:
            for line in fp:
                parsed = parse_s3_line(line)
                if parsed is not None:
                    result_list.append(parsed)
    return result_list


def calculate_legal_persons(json_list: Iterable[Dict[str, Any]]) -> Dict[str, int]:
    """Count appearances for legal person entities represented by directors."""

    names_dict: Dict[str, int] = {}
    for company in json_list:
        for director in company["董監事名單"]:
            legal_person = director.get("所代表法人")
            if isinstance(legal_person, list) and len(legal_person) > 1 and legal_person[1]:
                names_dict[legal_person[1]] = names_dict.get(legal_person[1], 0) + 1
    return dict(sorted(names_dict.items(), key=lambda item: item[1], reverse=True))


def normalize_capital(raw_value: Any) -> int:
    """Convert capital amount string into an integer value."""

    digits = re.sub(r"[^\d]", "", str(raw_value or ""))
    return int(digits) if digits else 0


def create_empty_node() -> Dict[str, Any]:
    return {"in": [], "out": []}


def build_graph(json_list: List[Dict[str, Any]]) -> Dict[str, Dict[str, Any]]:
    """Create the relationship graph between companies and legal persons."""

    graph_dict: Dict[str, Dict[str, Any]] = {
        key: create_empty_node() for key in calculate_legal_persons(json_list)
    }
    for company in json_list:
        company_name = company["公司名稱"]
        graph_dict.setdefault(company_name, create_empty_node())
        for investor in company["董監事名單"]:
            legal_person = investor.get("所代表法人")
            if not (isinstance(legal_person, list) and len(legal_person) > 1):
                continue
            investor_name = legal_person[1]
            if investor_name not in graph_dict:
                continue
            if investor_name not in graph_dict[company_name]["in"]:
                graph_dict[company_name]["in"].append(investor_name)
            if company_name not in graph_dict[investor_name]["out"]:
                graph_dict[investor_name]["out"].append(company_name)
    return graph_dict


def build_details(json_list: List[Dict[str, Any]]) -> Dict[str, Dict[str, Any]]:
    details: Dict[str, Dict[str, Any]] = {}
    for company in json_list:
        capital = normalize_capital(company["資本總額"])
        paid_in = normalize_capital(company.get("實收資本額"))
        record: Dict[str, Any] = {
            "id": company["id"],
            "資本總額": capital,
            "代表人姓名": company["代表人姓名"],
            "公司所在地": company["公司所在地"],
        }
        if paid_in and paid_in != capital:
            record["實收資本額"] = paid_in
        if company.get("設立"):
            record["設立"] = company["設立"]
        if company.get("變更"):
            record["變更"] = company["變更"]
        authority = company.get("機關") or company.get("登記機關")
        if authority:
            record["機關"] = authority
        if company.get("營業項目"):
            record["營業項目"] = company["營業項目"]
        details[company["公司名稱"]] = record
    return details


def save_json(data: Dict[str, Any], file_name: str) -> None:
    """Atomically persist a UTF-8 JSON data file."""

    target = Path(file_name)
    temporary = target.with_suffix(f"{target.suffix}.tmp")
    with temporary.open("w", encoding="utf-8") as fp:
        json.dump(data, fp, ensure_ascii=False, separators=(",", ":"))
    temporary.replace(target)


def save_chunks(data: Dict[str, Dict[str, Any]], output_dir: Path, prefix: str, chunk_count: int) -> None:
    """Split data below GitHub's 100 MB per-file limit for Pages deployment."""

    output_dir.mkdir(parents=True, exist_ok=True)
    chunks: List[Dict[str, Dict[str, Any]]] = [dict() for _ in range(chunk_count)]
    for index, (name, record) in enumerate(data.items()):
        chunks[index % chunk_count][name] = record
    names = []
    for index, chunk in enumerate(chunks):
        name = f"{prefix}_{index}.json"
        save_json(chunk, str(output_dir / name))
        names.append(name)
    save_json({"chunks": names}, str(output_dir / f"{prefix}_manifest.json"))


def save_details_chunks(details: Dict[str, Dict[str, Any]], output_dir: Path, chunk_count: int = 8) -> None:
    save_chunks(details, output_dir, "company_details", chunk_count)


def save_graph_chunks(graph: Dict[str, Dict[str, Any]], output_dir: Path, chunk_count: int = 4) -> None:
    save_chunks(graph, output_dir, "graph", chunk_count)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Build the company relationship data files.")
    parser.add_argument("--refresh", action="store_true", help="Re-download raw source snapshots.")
    args = parser.parse_args()
    data_list = read_source_data(DATA_SOURCE_LIST, Path("./cache"), args.refresh)
    print("total count company:", len(data_list))
    save_graph_chunks(build_graph(data_list), Path("./public/data"))
    save_details_chunks(build_details(data_list), Path("./public/data"))
