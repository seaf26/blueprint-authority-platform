<?php

namespace App\Modules\Tender\BoqSheet;

use RuntimeException;
use ZipArchive;

/**
 * Spec 358 part 2: the priced BOQ as a small .xlsx, made on the server when a bidder seals their prices. It is what
 * the committee downloads at opening, so it carries rates, amounts, section subtotals and the grand total as plain
 * numbers. Column G (hidden) keeps each line's id and column H (hidden) its type, so part 3 can read it back.
 */
final class BoqPricedWorkbook
{
    /**
     * @param  array{title:string,currency:string,rtl:bool,sections:list<array{title:string,lines:list<array{id:string,ref:string,description:string,unit:string,quantity:?string,kind:string,rate:?string,amount:?string}>,subtotal:string}>,total:string}  $priced
     * @param  array<string,string>  $labels
     */
    public static function bytes(array $priced, array $labels): string
    {
        $rows = [];
        $r = 1;
        $rows[] = self::row($r++, [['A', self::text($priced['title']), 1]]);
        $rows[] = self::row($r++, [['A', self::text($labels['currency'].': '.$priced['currency']), 0]]);
        $head = [];
        foreach (['A' => 'no', 'B' => 'description', 'C' => 'unit', 'D' => 'quantity', 'E' => 'rate', 'F' => 'amount', 'G' => 'lineId', 'H' => 'kind'] as $col => $key) {
            $head[] = [$col, self::text($labels[$key]), 2];
        }
        $rows[] = self::row($r++, $head);
        foreach ($priced['sections'] as $section) {
            $rows[] = self::row($r++, [['A', '', 3], ['B', self::text($section['title']), 3], ['C', '', 3], ['D', '', 3], ['E', '', 3], ['F', '', 3]]);
            foreach ($section['lines'] as $line) {
                $cells = [['A', self::text($line['ref']), 0], ['B', self::text($line['description']), 4], ['C', self::text($line['unit']), 0]];
                if ($line['quantity'] !== null) {
                    $cells[] = ['D', self::number($line['quantity']), 5];
                }
                if ($line['rate'] !== null) {
                    $cells[] = ['E', self::number($line['rate']), 6];
                }
                if ($line['amount'] !== null) {
                    $cells[] = ['F', self::number($line['amount']), 6];
                }
                $cells[] = ['G', self::text($line['id']), 0];
                $cells[] = ['H', self::text($line['kind']), 0];
                $rows[] = self::row($r++, $cells);
            }
            $rows[] = self::row($r++, [['B', self::text($labels['sectionTotal'].' — '.$section['title']), 3], ['F', self::number($section['subtotal']), 7]]);
        }
        $rows[] = self::row($r, [['B', self::text($labels['grandTotal']), 3], ['F', self::number($priced['total']), 7]]);

        $sheet = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            .'<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            .'<sheetViews><sheetView workbookViewId="0"'.($priced['rtl'] ? ' rightToLeft="1"' : '').'>'
            .'<pane ySplit="3" topLeftCell="A4" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
            .'<cols><col min="1" max="1" width="9" customWidth="1"/><col min="2" max="2" width="60" customWidth="1"/>'
            .'<col min="3" max="3" width="10" customWidth="1"/><col min="4" max="4" width="13" customWidth="1"/>'
            .'<col min="5" max="5" width="14" customWidth="1"/><col min="6" max="6" width="18" customWidth="1"/>'
            .'<col min="7" max="8" width="38" hidden="1" customWidth="1"/></cols>'
            .'<sheetData>'.implode('', $rows).'</sheetData></worksheet>';

        $styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            .'<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            .'<numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0.###"/><numFmt numFmtId="165" formatCode="#,##0.00"/></numFmts>'
            .'<fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font></fonts>'
            .'<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'
            .'<fill><patternFill patternType="solid"><fgColor rgb="FFEFEFEA"/></patternFill></fill></fills>'
            .'<borders count="2"><border/><border><left style="thin"><color rgb="FFD0D0CC"/></left><right style="thin"><color rgb="FFD0D0CC"/></right>'
            .'<top style="thin"><color rgb="FFD0D0CC"/></top><bottom style="thin"><color rgb="FFD0D0CC"/></bottom></border></borders>'
            .'<cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="8"><xf/>'
            .'<xf fontId="2" applyFont="1"/>'
            .'<xf fontId="1" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>'
            .'<xf fontId="1" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1"/>'
            .'<xf borderId="1" applyBorder="1"><alignment wrapText="1" vertical="top"/></xf>'
            .'<xf numFmtId="164" borderId="1" applyNumberFormat="1" applyBorder="1"/>'
            .'<xf numFmtId="165" borderId="1" applyNumberFormat="1" applyBorder="1"/>'
            .'<xf numFmtId="165" fontId="1" fillId="2" borderId="1" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>'
            .'</cellXfs></styleSheet>';

        $parts = [
            '[Content_Types].xml' => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                .'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
                .'<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
                .'<Default Extension="xml" ContentType="application/xml"/>'
                .'<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
                .'<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
                .'<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
            '_rels/.rels' => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                .'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                .'<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
            'xl/workbook.xml' => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                .'<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
                .'<sheets><sheet name="'.self::escape(mb_substr($labels['sheetName'], 0, 31)).'" sheetId="1" r:id="rId1"/></sheets></workbook>',
            'xl/_rels/workbook.xml.rels' => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                .'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                .'<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
                .'<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
            'xl/worksheets/sheet1.xml' => $sheet,
            'xl/styles.xml' => $styles,
        ];

        $path = tempnam(sys_get_temp_dir(), 'boq');
        if ($path === false) {
            throw new RuntimeException('No temporary file for the priced BOQ.');
        }
        try {
            $zip = new ZipArchive;
            if ($zip->open($path, ZipArchive::OVERWRITE) !== true) {
                throw new RuntimeException('Could not write the priced BOQ.');
            }
            foreach ($parts as $name => $xml) {
                $zip->addFromString($name, $xml);
                // A fixed time keeps the bytes the same for the same prices, so a retried seal is recognised.
                $zip->setMtimeName($name, 315532800);
            }
            $zip->close();
            $bytes = file_get_contents($path);
            if (! is_string($bytes)) {
                throw new RuntimeException('Could not read the priced BOQ.');
            }

            return $bytes;
        } finally {
            @unlink($path);
        }
    }

    /**
     * Part 3: reads a priced BOQ back at opening. Rows are matched to the sheet by line id (the column that holds the
     * most known ids, normally the hidden column G). Rate, amount and quantity columns are found by their headings,
     * else E, F and D. Returns null when the file is not a priced copy of this sheet (for example a PDF).
     *
     * @param  list<string>  $knownIds
     * @return array{lines:array<string,array{rate:?string,amount:?string,quantity:?string,unreadable:bool}>,unknownRows:int}|null
     */
    public static function read(string $bytes, array $knownIds): ?array
    {
        if (! str_starts_with($bytes, 'PK')) {
            return null;
        }
        $path = tempnam(sys_get_temp_dir(), 'boqr');
        if ($path === false) {
            return null;
        }
        try {
            file_put_contents($path, $bytes);
            $zip = new ZipArchive;
            if ($zip->open($path) !== true) {
                return null;
            }
            $sheetXml = $zip->getFromName('xl/worksheets/sheet1.xml');
            $shared = $zip->getFromName('xl/sharedStrings.xml');
            $zip->close();
        } finally {
            @unlink($path);
        }
        if (! is_string($sheetXml)) {
            return null;
        }
        $previous = libxml_use_internal_errors(true);
        $sheet = simplexml_load_string($sheetXml, options: LIBXML_NONET);
        $strings = [];
        if (is_string($shared) && ($sharedXml = simplexml_load_string($shared, options: LIBXML_NONET)) !== false) {
            foreach ($sharedXml->si as $item) {
                $strings[] = self::cellText($item);
            }
        }
        libxml_use_internal_errors($previous);
        if ($sheet === false) {
            return null;
        }

        /** @var list<array<int,string>> $rows */
        $rows = [];
        foreach ($sheet->sheetData->row as $row) {
            $cells = [];
            foreach ($row->c as $cell) {
                $ref = (string) $cell['r'];
                $column = self::columnIndex(preg_replace('/\d+$/', '', $ref) ?? '');
                $type = (string) $cell['t'];
                $value = match ($type) {
                    'inlineStr' => self::cellText($cell->is),
                    's' => $strings[(int) $cell->v] ?? '',
                    default => (string) $cell->v,
                };
                $cells[$column] = trim($value);
            }
            $rows[] = $cells;
        }

        $known = array_flip($knownIds);
        $hits = [];
        foreach ($rows as $cells) {
            foreach ($cells as $column => $value) {
                if (isset($known[$value])) {
                    $hits[$column] = ($hits[$column] ?? 0) + 1;
                }
            }
        }
        if ($hits === []) {
            return null;
        }
        arsort($hits);
        $idColumn = (int) array_key_first($hits);
        [$quantityColumn, $rateColumn, $amountColumn] = [3, 4, 5];
        // Headings are looked for only above the first priced line, so line text (or the "rateOnly" type) never counts.
        $headingRows = [];
        foreach ($rows as $cells) {
            if (isset($known[$cells[$idColumn] ?? ''])) {
                break;
            }
            $headingRows[] = $cells;
        }
        foreach ($headingRows as $cells) {
            $found = false;
            foreach ($cells as $column => $value) {
                foreach (explode('/', $value) as $part) {
                    $part = trim($part);
                    if (preg_match('/^(rate|unit rate|unit price|price|الفئة|فئة|سعر الوحدة|السعر)/iu', $part) === 1) {
                        $rateColumn = $column;
                        $found = true;
                    } elseif (preg_match('/^(amount|total|الإجمالي|الاجمالي|القيمة|جملة)/iu', $part) === 1) {
                        $amountColumn = $column;
                    } elseif (preg_match('/^(qty|quantity|الكمية|الكميه|كمية)/iu', $part) === 1) {
                        $quantityColumn = $column;
                    }
                }
            }
            if ($found) {
                break;
            }
        }

        $lines = [];
        $unknownRows = 0;
        foreach ($rows as $cells) {
            $id = $cells[$idColumn] ?? '';
            if (! preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i', $id)) {
                continue;
            }
            if (! isset($known[$id])) {
                $unknownRows++;

                continue;
            }
            if (isset($lines[$id])) {
                continue;
            }
            $rate = self::money($cells[$rateColumn] ?? '');
            $lines[$id] = [
                'rate' => $rate === false ? null : $rate,
                'amount' => ($amount = self::money($cells[$amountColumn] ?? '')) === false ? null : $amount,
                'quantity' => ($quantity = self::quantity($cells[$quantityColumn] ?? '')) === false ? null : $quantity,
                'unreadable' => $rate === false,
            ];
        }

        return ['lines' => $lines, 'unknownRows' => $unknownRows];
    }

    /** A non-negative number rounded half up to 2 places; null when empty; false when not a number. */
    private static function money(string $value): string|null|false
    {
        $value = str_replace([',', ' '], '', $value);
        if ($value === '') {
            return null;
        }
        if (preg_match('/^\d{1,15}(\.\d+)?([eE][-+]?\d+)?$/', $value) !== 1) {
            return false;
        }
        if (stripos($value, 'e') !== false) {
            $value = number_format((float) $value, 6, '.', '');
        }

        return BoqSheetValues::decimal(bcadd($value, '0.005', 2), 2);
    }

    private static function quantity(string $value): string|null|false
    {
        $value = str_replace([',', ' '], '', $value);
        if ($value === '') {
            return null;
        }
        if (preg_match('/^\d{1,15}(\.\d+)?$/', $value) !== 1) {
            return false;
        }

        return BoqSheetValues::decimal(bcadd($value, '0.0005', 3), 3);
    }

    private static function cellText(\SimpleXMLElement $node): string
    {
        $text = (string) $node->t;
        foreach ($node->r as $run) {
            $text .= (string) $run->t;
        }

        return $text;
    }

    private static function columnIndex(string $letters): int
    {
        $index = 0;
        foreach (str_split(strtoupper($letters)) as $letter) {
            $index = $index * 26 + (ord($letter) - 64);
        }

        return $index - 1;
    }

    /** @param list<array{0:string,1:string,2:int}> $cells */
    private static function row(int $r, array $cells): string
    {
        $out = '<row r="'.$r.'">';
        foreach ($cells as [$col, $content, $style]) {
            // An empty cell is self-closing; text and number cells bring their own closing tag.
            $out .= '<c r="'.$col.$r.'"'.($style > 0 ? ' s="'.$style.'"' : '').($content === '' ? '/>' : $content);
        }

        return $out.'</row>';
    }

    private static function text(string $value): string
    {
        return $value === '' ? '/>' : ' t="inlineStr"><is><t xml:space="preserve">'.self::escape($value).'</t></is></c>';
    }

    private static function number(string $value): string
    {
        return '><v>'.$value.'</v></c>';
    }

    private static function escape(string $value): string
    {
        $clean = preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F]/', ' ', $value) ?? '';

        return htmlspecialchars($clean, ENT_XML1 | ENT_QUOTES, 'UTF-8');
    }
}
