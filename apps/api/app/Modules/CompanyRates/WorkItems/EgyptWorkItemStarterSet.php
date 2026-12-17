<?php

namespace App\Modules\CompanyRates\WorkItems;

/**
 * Spec 359: the starter categories and subcategories every company's work-items library begins with (owner answer
 * 17 Dec: "Egypt common set", Arabic + English with CSI codes, no items). Keys never change once released: they are how
 * a second copy finds rows it already made. Wording can change here; companies that renamed a row keep their name.
 */
final class EgyptWorkItemStarterSet
{
    /**
     * Category: [key, CSI code, Arabic, English, subcategories]; subcategory: [CSI code, Arabic, English].
     *
     * @var list<array{string,string,string,string,list<array{string,string,string}>}>
     */
    private const SET = [
        ['preliminaries', '01', 'الأعمال التمهيدية والعامة', 'Preliminaries & general', [
            ['01 50 00', 'مرافق الموقع المؤقتة', 'Temporary facilities'],
            ['01 71 00', 'الرفع المساحي والتوقيع', 'Survey & setting out'],
            ['01 45 00', 'الاختبارات ومراقبة الجودة', 'Testing & quality control'],
            ['01 74 00', 'النظافة ونقل المخلفات', 'Cleaning & waste removal'],
        ]],
        ['demolition', '02 41 00', 'أعمال الهدم والإزالة', 'Demolition & removal', [
            ['02 41 16', 'هدم المباني', 'Building demolition'],
            ['02 41 19', 'الهدم الجزئي والتكسير', 'Selective demolition & breaking'],
            ['02 41 13', 'إزالة الأرصفة والطرق', 'Removal of paving'],
        ]],
        ['earthworks', '31', 'أعمال الحفر والردم', 'Earthworks', [
            ['31 10 00', 'تجهيز وتطهير الموقع', 'Site clearing'],
            ['31 23 16', 'الحفر', 'Excavation'],
            ['31 23 23', 'الردم والدمك', 'Backfill & compaction'],
            ['31 23 19', 'نزح المياه', 'Dewatering'],
            ['31 31 16', 'مقاومة النمل الأبيض', 'Termite treatment'],
        ]],
        ['concrete', '03', 'أعمال الخرسانة', 'Concrete works', [
            ['03 30 53', 'خرسانة عادية', 'Plain concrete'],
            ['03 30 00', 'خرسانة مسلحة مصبوبة بالموقع', 'Cast-in-place reinforced concrete'],
            ['03 20 00', 'حديد التسليح', 'Reinforcing steel'],
            ['03 10 00', 'الشدات والفرم', 'Formwork'],
            ['03 40 00', 'خرسانة سابقة الصب', 'Precast concrete'],
            ['03 01 00', 'ترميم وإصلاح الخرسانة', 'Concrete repair'],
        ]],
        ['masonry', '04', 'أعمال المباني', 'Masonry', [
            ['04 21 00', 'مباني الطوب', 'Brick masonry'],
            ['04 22 00', 'مباني البلوك', 'Block masonry'],
            ['04 43 00', 'مباني الحجر', 'Stone masonry'],
            ['04 05 13', 'المونات', 'Mortars'],
        ]],
        ['waterproofing', '07', 'أعمال العزل', 'Waterproofing & insulation', [
            ['07 11 00', 'العزل ضد الرطوبة', 'Damp-proofing'],
            ['07 13 00', 'العزل المائي بالأغشية', 'Membrane waterproofing'],
            ['07 21 00', 'العزل الحراري', 'Thermal insulation'],
            ['07 92 00', 'الفواصل والمانعات', 'Joint sealants'],
        ]],
        ['plastering', '09 24 00', 'أعمال البياض والأسقف', 'Plastering & ceilings', [
            ['09 24 23', 'البياض الداخلي', 'Internal plaster'],
            ['09 24 13', 'البياض الخارجي', 'External render'],
            ['09 21 16', 'الجبس بورد', 'Gypsum board'],
            ['09 51 00', 'الأسقف المعلقة', 'Suspended ceilings'],
        ]],
        ['flooring', '09 30 00', 'أعمال الأرضيات والتكسيات', 'Flooring & cladding', [
            ['09 30 13', 'بلاط السيراميك', 'Ceramic tiling'],
            ['09 30 33', 'البورسلين', 'Porcelain tiling'],
            ['09 63 40', 'الرخام', 'Marble'],
            ['09 63 43', 'الجرانيت', 'Granite'],
            ['09 65 00', 'الأرضيات المرنة (فينيل)', 'Resilient (vinyl) flooring'],
            ['09 66 00', 'الترازو', 'Terrazzo'],
        ]],
        ['painting', '09 90 00', 'أعمال الدهانات', 'Painting', [
            ['09 91 23', 'دهانات داخلية', 'Interior painting'],
            ['09 91 13', 'دهانات خارجية', 'Exterior painting'],
            ['09 96 00', 'دهانات خاصة (إيبوكسي)', 'Special coatings (epoxy)'],
        ]],
        ['doors', '08', 'أعمال النجارة والأبواب', 'Doors & joinery', [
            ['08 14 00', 'الأبواب الخشبية', 'Wood doors'],
            ['08 11 00', 'الأبواب المعدنية', 'Metal doors'],
            ['08 71 00', 'الإكسسوارات والكوالين', 'Door hardware'],
            ['06 40 00', 'النجارة المعمارية', 'Architectural woodwork'],
        ]],
        ['aluminium', '08 40 00', 'أعمال الألوميتال والزجاج', 'Aluminium & glazing', [
            ['08 51 13', 'شبابيك ألوميتال', 'Aluminium windows'],
            ['08 44 00', 'الواجهات الزجاجية', 'Curtain walls'],
            ['08 80 00', 'الزجاج', 'Glazing'],
        ]],
        ['metalwork', '05', 'أعمال الحدادة والمعادن', 'Metalwork', [
            ['05 12 00', 'الهياكل المعدنية', 'Structural steel'],
            ['05 52 00', 'الدرابزينات', 'Railings'],
            ['05 50 00', 'المشغولات المعدنية', 'Metal fabrications'],
        ]],
        ['plumbing', '22', 'الأعمال الصحية', 'Plumbing', [
            ['22 11 00', 'تغذية المياه', 'Water supply'],
            ['22 13 00', 'الصرف الصحي', 'Sanitary drainage'],
            ['22 14 00', 'صرف الأمطار', 'Storm drainage'],
            ['22 40 00', 'الأجهزة الصحية', 'Plumbing fixtures'],
            ['22 33 00', 'السخانات', 'Water heaters'],
            ['22 11 23', 'الطلمبات', 'Pumps'],
        ]],
        ['electrical', '26', 'الأعمال الكهربائية', 'Electrical', [
            ['26 05 19', 'الكابلات والأسلاك', 'Cables & wires'],
            ['26 24 00', 'اللوحات الكهربائية', 'Panel boards'],
            ['26 27 26', 'المفاتيح والمخارج', 'Switches & sockets'],
            ['26 51 00', 'الإنارة', 'Lighting'],
            ['26 05 26', 'التأريض', 'Earthing'],
            ['27 10 00', 'التيار الخفيف', 'Low current & data'],
            ['26 32 13', 'المولدات', 'Generators'],
        ]],
        ['hvac', '23', 'أعمال التكييف والتهوية', 'HVAC', [
            ['23 81 26', 'التكييف المنفصل', 'Split units'],
            ['23 74 00', 'وحدات التكييف المركزي', 'Central & packaged units'],
            ['23 31 00', 'مجاري الهواء', 'Ductwork'],
            ['23 34 00', 'مراوح الشفط والتهوية', 'Fans & ventilation'],
        ]],
        ['fire', '21', 'أعمال مكافحة الحريق', 'Fire protection', [
            ['21 13 00', 'الرشاشات', 'Sprinklers'],
            ['21 12 00', 'خراطيم الحريق', 'Hose reels & standpipes'],
            ['28 31 00', 'الإنذار ضد الحريق', 'Fire alarm'],
            ['21 30 00', 'طلمبات الحريق', 'Fire pumps'],
        ]],
        ['external', '32', 'الأعمال الخارجية والموقع العام', 'External works & landscaping', [
            ['32 12 00', 'الأسفلت', 'Asphalt paving'],
            ['32 14 00', 'الإنترلوك', 'Interlocking pavers'],
            ['32 16 00', 'البردورات', 'Kerbs'],
            ['32 31 00', 'الأسوار والبوابات', 'Fences & gates'],
            ['32 90 00', 'الزراعة واللاندسكيب', 'Planting & landscaping'],
            ['32 84 00', 'الري', 'Irrigation'],
            ['33 40 00', 'صرف الموقع', 'Site drainage'],
        ]],
    ];

    /**
     * @return list<array{key:string,csiCode:string,nameAr:string,nameEn:string,subcategories:list<array{key:string,csiCode:string,nameAr:string,nameEn:string}>}>
     */
    public static function categories(): array
    {
        return array_map(static fn (array $category): array => [
            'key' => 'cat.'.$category[0], 'csiCode' => $category[1], 'nameAr' => $category[2], 'nameEn' => $category[3],
            'subcategories' => array_map(static fn (array $sub): array => [
                'key' => 'sub.'.str_replace(' ', '-', $sub[0]), 'csiCode' => $sub[0], 'nameAr' => $sub[1], 'nameEn' => $sub[2],
            ], $category[4]),
        ], self::SET);
    }

    /** How many rows a complete copy has, categories and subcategories together. */
    public static function rowCount(): int
    {
        return array_sum(array_map(static fn (array $category): int => 1 + count($category[4]), self::SET));
    }
}
