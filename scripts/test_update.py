import json
import unittest

import update


class UpdatePipelineTests(unittest.TestCase):
    def test_normalize_tax_id_zero_pads_eight_digits(self):
        self.assertEqual(update.normalize_tax_id("00000005", "5"), "00000005")
        self.assertEqual(update.normalize_tax_id("00123456", None), "00123456")
        self.assertEqual(update.normalize_tax_id("", 123), "00000123")

    def test_format_tw_date_supports_dict_and_iso(self):
        self.assertEqual(update.format_tw_date({"year": 2020, "month": 3, "day": 5}), "2020-03-05")
        self.assertEqual(update.format_tw_date({"year": 2021, "month": 11, "day": 19}), "2021-11-19")
        self.assertIsNone(update.format_tw_date(None))

    def test_extract_business_items_limits_and_cleans(self):
        target = {
            "所營事業資料": [
                ["F101010", "農產品批發業"],
                ["I301010", "資訊軟體服務業"],
                ["F401010", "國際貿易業"],
                ["J304010", "圖書出版業"],
                ["IZ99990", "其他工商服務業"],
                ["ZZ99999", "除許可業務外，得經營法令非禁止或限制之業務"],
            ]
        }
        items = update.extract_business_items(target, limit=5)
        self.assertEqual(len(items), 5)
        self.assertEqual(items[0], "農產品批發業")
        self.assertNotIn("除許可業務外，得經營法令非禁止或限制之業務", items)

    def test_parse_s3_line_active_company_and_business(self):
        company_line = "00000005," + json.dumps(
            {
                "id": "5",
                "公司名稱": "測試股份有限公司",
                "公司狀況": "核准設立",
                "資本總額(元)": "10,000,000",
                "實收資本額(元)": "5,000,000",
                "代表人姓名": "王小明",
                "公司所在地": "臺北市信義區",
                "登記機關": "臺北市政府",
                "核准設立日期": {"year": 2015, "month": 1, "day": 2},
                "最後核准變更日期": {"year": 2024, "month": 8, "day": 9},
                "所營事業資料": [["I301010", "資訊軟體服務業"]],
                "董監事名單": [{"姓名": "王小明", "出資額": 500000}],
            },
            ensure_ascii=False,
        )
        parsed = update.parse_s3_line(company_line)
        self.assertIsNotNone(parsed)
        self.assertEqual(parsed["id"], "00000005")
        self.assertEqual(parsed["設立"], "2015-01-02")
        self.assertEqual(parsed["變更"], "2024-08-09")
        self.assertEqual(parsed["登記機關"], "臺北市政府")
        self.assertEqual(parsed["營業項目"], ["資訊軟體服務業"])

        details = update.build_details([parsed])
        rec = details["測試股份有限公司"]
        self.assertEqual(rec["id"], "00000005")
        self.assertEqual(rec["資本總額"], 10000000)
        self.assertEqual(rec["實收資本額"], 5000000)
        self.assertEqual(rec["設立"], "2015-01-02")
        self.assertEqual(rec["變更"], "2024-08-09")
        self.assertEqual(rec["機關"], "臺北市政府")
        self.assertEqual(rec["營業項目"], ["資訊軟體服務業"])

        dissolved_line = "00000006," + json.dumps(
            {
                "id": "6",
                "公司名稱": "已解散公司",
                "公司狀況": "解散",
                "代表人姓名": "陳大華",
            },
            ensure_ascii=False,
        )
        self.assertIsNone(update.parse_s3_line(dissolved_line))


if __name__ == "__main__":
    unittest.main()
