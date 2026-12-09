<?php

namespace App\Modules\Site\Forms;

/**
 * Quality control and site permit forms added on 2026-12-09 (owner: "implement all of your ideas", spec 340). The
 * field lists follow common QA/QC paper forms used on Egyptian sites; the wording and layout are our own.
 * Checklists are filled by the consultant when answering; the contractor fills the request part.
 */
final class SiteFormCatalogueQuality
{
    use SiteFormBuilders;

    /** @return list<array<string,mixed>> */
    public static function forms(): array
    {
        return [
            self::adviceOfDefects(),
            self::coringRequest(),
            self::packageHandover(),
            self::ceilingClosure(),
            self::pressureTest(),
            self::ductLeakageTest(),
            self::airflowTest(),
            self::activityChecklist('drainage-pipe-checklist', 'DPC', 47, 'Drainage and Water Pipe Checklist', 'قائمة فحص مواسير الصرف والتغذية', [
                [['Material', 'الخامات'], [['pipe-size', 'Pipe size', 'مقاس المواسير'], ['fittings', 'Fittings', 'القطع الخاصة'], ['sealant', 'Sealant', 'مواد اللحام والعزل']]],
                [['Installation', 'التركيب'], [['insulation', 'Insulation', 'العزل'], ['levels', 'Survey levels and coordinates', 'المناسيب والإحداثيات'], ['supports', 'Pipe supports', 'حوامل المواسير'], ['installation', 'Pipe installation', 'تركيب المواسير'], ['encasing', 'Concrete encasing dimensions', 'أبعاد التغليف الخرساني']]],
                [['Test', 'الاختبار'], [['test', 'Test', 'الاختبار']]],
            ]),
            self::activityChecklist('electrical-conduits', 'ECD', 48, 'Underground Electrical Conduits and Ducts', 'مواسير ومجاري الكهرباء الأرضية', [
                [['Material', 'الخامات'], [['upvc-pipes', 'UPVC pipes', 'مواسير UPVC'], ['size', 'Size as per drawing', 'المقاس حسب اللوحة'], ['elbows', 'Long radius elbows', 'الأكواع طويلة القطر']]],
                [['Installation', 'التركيب'], [['levels', 'Survey levels and coordinates', 'المناسيب والإحداثيات'], ['spacers', 'Supports and spacers', 'الحوامل والفواصل'], ['encasing', 'Concrete encasing', 'التغليف الخرساني'], ['plugs', 'Plugs and protection', 'السدادات والحماية']]],
            ]),
            self::activityChecklist('blockwork-checklist', 'BWC', 49, 'Block Works Checklist', 'قائمة فحص أعمال المباني', [
                [['Block works', 'أعمال المباني'], [
                    ['cleanliness', 'Cleanliness', 'النظافة'], ['alignment', 'Alignment, placement and plumbness', 'الاستقامة والتوقيع والرأسية'],
                    ['materials', 'Specified materials', 'الخامات المحددة'], ['mortar', 'Mortar mix and proportions', 'خلطة المونة ونسبها'],
                    ['joints', 'Joints as specified', 'العراميس حسب المواصفات'], ['accessories', 'Insulation, reinforcement and accessories', 'العزل والتسليح والملحقات'],
                    ['openings', 'Service openings and block-outs', 'فتحات الخدمات'], ['proceed', 'Ready for the next phase', 'جاهز للمرحلة التالية'],
                ]],
            ]),
            self::activityChecklist('survey-checklist', 'SWC', 50, 'Survey Works Checklist', 'قائمة فحص الأعمال المساحية', [
                [['Survey', 'المساحة'], [
                    ['control-points', 'Control points', 'نقاط التحكم'], ['bench-mark', 'Bench mark', 'الروبير'], ['alignment', 'Alignment', 'الاستقامة'],
                    ['coordinates', 'Coordinates', 'الإحداثيات'], ['levels', 'Levels', 'المناسيب'], ['verticality', 'Verticality', 'الرأسية'], ['data', 'Survey data', 'البيانات المساحية'],
                ]],
            ]),
            self::activityChecklist('hvac-checklist', 'HVC', 51, 'HVAC Checklist', 'قائمة فحص أعمال التكييف', [
                [['Fabrication', 'التصنيع'], [['materials', 'Materials', 'الخامات'], ['duct', 'Duct', 'مجاري الهواء'], ['joint-type', 'Type of joint', 'نوع الوصلات'], ['fittings', 'Fittings', 'القطع الخاصة']]],
                [['Installation', 'التركيب'], [['coordination', 'Level of coordination', 'التنسيق مع الأعمال الأخرى'], ['method', 'Method of installation', 'طريقة التركيب'], ['joints', 'Joints', 'الوصلات'], ['sealant', 'Sealant / gasket', 'مواد العزل / الجوانات'], ['supports', 'Supports', 'الحوامل']]],
                [['Insulation', 'العزل'], [['insulation-material', 'Material', 'الخامة'], ['laps', 'Joints / laps', 'الوصلات / التراكب'], ['wrapping', 'Cloth wrapping', 'التغليف بالقماش'], ['paint', 'Paint', 'الدهان']]],
                [['Test', 'الاختبار'], [['test', 'Test', 'الاختبار']]],
            ]),
            self::mortarCubeTest(),
            self::sieveAnalysis(),
            self::fieldDensity(),
            self::excavationPermit(),
            self::dailyWorkProgramme(),
            self::scopeChangeRequest(),
        ];
    }

    /** @return array<string,mixed> */
    private static function adviceOfDefects(): array
    {
        return self::form('advice-of-defects', 'ADV', 40, 'Advice of Defects', 'إخطار بعيوب', 'consultant', 'contractor', true, [
            'content' => [
                self::field('location', 'Location', 'الموقع', 'text', ['required' => true, 'max' => 200]),
                self::workItem(),
                self::field('activity', 'Programme activity', 'النشاط بالبرنامج الزمني', 'text', ['max' => 200]),
                self::field('description', 'Defect description', 'وصف العيب', 'longtext', ['required' => true]),
                self::field('respondWithinDays', 'Respond within (days)', 'الرد خلال (يوم)', 'number', ['max' => 365]),
            ],
            'reply' => [
                self::field('actionTaken', 'Action taken', 'الإجراء المتخذ', 'longtext', ['required' => true]),
                self::field('clearedDate', 'Date defect cleared', 'تاريخ إزالة العيب', 'date', ['required' => true]),
            ],
            'close' => [
                self::choice('closeResult', 'Consultant check', 'مراجعة الاستشاري', [
                    self::option('cleared', 'Defect cleared', 'تمت إزالة العيب'),
                    self::option('not-cleared', 'Not cleared — a new advice will follow', 'لم تتم الإزالة — يصدر إخطار جديد'),
                ], false, true),
                self::field('comments', 'Comments', 'ملاحظات', 'longtext'),
            ],
        ], [
            self::signature('Consultant (issued by)', 'الاستشاري (مُصدر الإخطار)', 'content'),
            self::signature('Contractor', 'المقاول', 'reply'),
            self::signature('Consultant (checked)', 'الاستشاري (المراجعة)', 'close'),
        ], ['contractor', 'owner']);
    }

    /** @return array<string,mixed> */
    private static function coringRequest(): array
    {
        return self::form('coring-request', 'COR', 41, 'Request for Coring', 'طلب تخريم (كور)', 'contractor', 'consultant', false, [
            'content' => [
                self::field('requiredBy', 'Coring required by', 'مطلوب قبل', 'date', ['required' => true]),
                self::field('level', 'Level', 'المنسوب / الدور', 'text', ['max' => 60]),
                self::field('area', 'Area', 'المنطقة', 'text', ['required' => true, 'max' => 200]),
                self::workItem(),
                self::choice('services', 'Services', 'الخدمات', [
                    self::option('plumbing', 'Plumbing', 'صحي'), self::option('electrical', 'Electrical', 'كهرباء'),
                    self::option('hvac', 'HVAC', 'تكييف'), self::option('fire-fighting', 'Fire fighting', 'حريق'),
                ], true),
                self::choice('reason', 'Coring needed because of', 'سبب التخريم', [
                    self::option('drawing-revision', 'Revised drawing', 'تعديل لوحة'),
                    self::option('instruction', 'Engineer\'s instruction / sketch', 'تعليمات / كروكي المهندس'),
                    self::option('site-condition', 'Site condition', 'ظروف الموقع'), self::option('other', 'Other', 'أخرى'),
                ]),
                self::field('drawingRevision', 'Drawing no. / revision', 'رقم اللوحة / الإصدار', 'text', ['max' => 120]),
                self::field('coreCount', 'Approximate no. of cores', 'العدد التقريبي للتخريمات', 'number', ['max' => 1000]),
                self::field('details', 'Details and sizes', 'التفاصيل والمقاسات', 'longtext'),
            ],
            'reply' => [
                self::decision4(),
                self::field('comments', 'Comments', 'ملاحظات', 'longtext'),
            ],
        ], [
            self::signature('Requested by (contractor)', 'مقدم الطلب (المقاول)', 'content'),
            self::signature('Consultant', 'الاستشاري', 'reply'),
        ]);
    }

    /** @return array<string,mixed> */
    private static function packageHandover(): array
    {
        return self::form('package-handover', 'HOP', 42, 'Handing Over Between Contractors', 'استلام وتسليم بين المقاولين', 'contractor', 'consultant', false, [
            'content' => [
                self::field('fromPackage', 'Handed over by (contractor / package)', 'المسلِّم (المقاول / الحزمة)', 'text', ['required' => true, 'max' => 200]),
                self::field('toPackage', 'Received by (contractor / package)', 'المستلِم (المقاول / الحزمة)', 'text', ['required' => true, 'max' => 200]),
                self::field('building', 'Building', 'المبنى', 'text', ['max' => 120]),
                self::field('area', 'Section / area', 'القطاع / المنطقة', 'text', ['max' => 200]),
                self::field('floor', 'Floor / level', 'الدور / المنسوب', 'text', ['max' => 60]),
                self::field('inspectionDate', 'Inspection date', 'تاريخ الفحص', 'date', ['required' => true]),
                self::field('inspectionTime', 'Time', 'الوقت', 'time'),
                self::table('items', 'Work to be inspected and handed over', 'الأعمال المطلوب فحصها وتسليمها', [
                    self::column('activity', 'Activity', 'النشاط', 'text', 200),
                    self::column('comments', 'Comments', 'ملاحظات', 'text', 300),
                ], 30, 6, true),
            ],
            'reply' => [
                self::resultChoice(),
                self::field('comments', 'Comments', 'ملاحظات', 'longtext'),
            ],
        ], [
            self::signature('Handing-over contractor', 'المقاول المسلِّم', 'content'),
            self::signature('Receiving contractor', 'المقاول المستلِم', null),
            self::signature('Consultant', 'الاستشاري', 'reply'),
        ]);
    }

    /** @return array<string,mixed> */
    private static function ceilingClosure(): array
    {
        return self::form('ceiling-closure', 'CSC', 43, 'Record of Ceiling Space Closure', 'محضر إغلاق الأسقف المعلقة', 'contractor', 'consultant', false, [
            'content' => [
                self::field('area', 'Area', 'المنطقة', 'text', ['required' => true, 'max' => 200]),
                self::field('floor', 'Floor / level', 'الدور / المنسوب', 'text', ['max' => 60]),
                self::field('room', 'Room', 'الغرفة', 'text', ['max' => 120]),
                self::field('grid', 'Grid ref.', 'محاور', 'text', ['max' => 60]),
                self::workItem(),
                self::field('specifics', 'Services above the ceiling', 'الأعمال أعلى السقف', 'longtext'),
                self::field('availableDate', 'Ready for inspection on', 'جاهز للفحص بتاريخ', 'date', ['required' => true]),
                self::field('availableTime', 'Time', 'الوقت', 'time'),
            ],
            'reply' => [
                self::field('inspectionDate', 'Inspection date', 'تاريخ الفحص', 'date'),
                self::choice('decision', 'Decision', 'القرار', [
                    self::option('approved', 'Approved — may be closed', 'موافق — يمكن الإغلاق'),
                    self::option('approved-subject-to', 'Approved subject to comments', 'موافق بشرط الملاحظات'),
                    self::option('rejected', 'Rejected', 'مرفوض'),
                ], false, true),
                self::field('comments', 'Comments', 'ملاحظات', 'longtext'),
            ],
        ], [
            self::signature('Contractor', 'المقاول', 'content'),
            self::signature('Consultant', 'الاستشاري', 'reply'),
        ]);
    }

    /** @return array<string,mixed> */
    private static function pressureTest(): array
    {
        return self::form('pressure-test', 'PTC', 44, 'Pressure Test Certificate (Hydrostatic / Pneumatic)', 'شهادة اختبار الضغط (مائي / هوائي)', 'contractor', 'consultant', false, [
            'content' => [
                ...self::qcHeader(),
                self::field('system', 'System', 'النظام', 'text', ['required' => true, 'max' => 200]),
                self::choice('testType', 'Test', 'نوع الاختبار', [
                    self::option('hydrostatic', 'Hydrostatic', 'مائي'), self::option('pneumatic', 'Pneumatic', 'هوائي'),
                ], false, true),
                self::field('limits', 'Limits of test', 'حدود الاختبار', 'text', ['max' => 200]),
                self::field('testPressure', 'Test pressure (bar)', 'ضغط الاختبار (بار)', 'number', ['max' => 1000, 'decimals' => 2]),
                self::field('attainedPressure', 'Attained pressure (bar)', 'الضغط المحقق (بار)', 'number', ['max' => 1000, 'decimals' => 2]),
                self::field('duration', 'Test duration', 'مدة الاختبار', 'text', ['max' => 60]),
                self::field('gaugeSerial', 'Gauge serial no.', 'رقم العداد', 'text', ['max' => 60]),
                self::field('gaugeLocation', 'Gauge location', 'مكان العداد', 'text', ['max' => 120]),
                self::table('lines', 'Lines tested', 'الخطوط المختبرة', [
                    self::column('point', 'Point / street', 'النقطة / الشارع', 'text', 120),
                    self::column('from', 'From', 'من', 'text', 60), self::column('to', 'To', 'إلى', 'text', 60),
                    self::column('length', 'Length (m)', 'الطول (م.ط)', 'number', 0, null, 2),
                    self::column('diameter', 'Diameter (mm)', 'القطر (مم)', 'number'),
                    self::column('pipeType', 'Pipe type', 'نوع المواسير', 'text', 60),
                    self::column('pressure', 'Measured (bar)', 'الضغط المقاس (بار)', 'number', 0, null, 2),
                    self::column('start', 'Start', 'البداية', 'time'), self::column('finish', 'Finish', 'النهاية', 'time'),
                    self::column('passed', 'Passed', 'ناجح', 'choice', 0, self::yesNo()),
                ], 30, 5),
                self::field('remarks', 'Remarks', 'ملاحظات', 'longtext'),
            ],
            'reply' => [self::resultChoice(), self::field('comments', 'Comments', 'ملاحظات', 'longtext')],
        ], self::qcSignatures());
    }

    /** @return array<string,mixed> */
    private static function ductLeakageTest(): array
    {
        return self::form('duct-leakage-test', 'DLT', 45, 'Duct Leakage Test Report', 'تقرير اختبار تسريب مجاري الهواء', 'contractor', 'consultant', false, [
            'content' => [
                ...self::qcHeader(),
                self::field('system', 'System', 'النظام', 'text', ['required' => true, 'max' => 200]),
                self::field('limits', 'Limits of test', 'حدود الاختبار', 'text', ['max' => 200]),
                self::field('staticPressure', 'Static pressure (Pa)', 'الضغط الاستاتيكي (باسكال)', 'number', ['max' => 100000, 'decimals' => 1]),
                self::field('instrument', 'Instrument used', 'الجهاز المستخدم', 'text', ['max' => 120]),
                self::field('extent', 'Extent of test', 'نطاق الاختبار', 'text', ['max' => 200]),
                self::field('findings', 'Findings', 'النتائج', 'longtext'),
                self::field('remarks', 'Remarks', 'ملاحظات', 'longtext'),
            ],
            'reply' => [self::resultChoice(), self::field('comments', 'Comments', 'ملاحظات', 'longtext')],
        ], self::qcSignatures());
    }

    /** @return array<string,mixed> */
    private static function airflowTest(): array
    {
        return self::form('airflow-test', 'AFT', 46, 'Airflow Test Report', 'تقرير اختبار تدفق الهواء', 'contractor', 'consultant', false, [
            'content' => [
                ...self::qcHeader(),
                self::field('tester', 'Tester used', 'جهاز القياس', 'text', ['max' => 120]),
                self::field('systems', 'Systems tested', 'الأنظمة المختبرة', 'text', ['required' => true, 'max' => 200]),
                self::table('outlets', 'Outlets', 'المخارج', [
                    self::column('floor', 'Floor', 'الدور', 'text', 40), self::column('room', 'Room', 'الغرفة', 'text', 60),
                    self::column('outletNo', 'Outlet no.', 'رقم المخرج', 'text', 30), self::column('outletType', 'Type', 'النوع', 'text', 40),
                    self::column('size', 'Size', 'المقاس', 'text', 40),
                    self::column('area', 'Area (m²)', 'المساحة (م²)', 'number', 0, null, 3),
                    self::column('velocity', 'Avg. velocity (m/min)', 'متوسط السرعة (م/د)', 'number', 0, null, 1),
                    self::computed('airflow', 'Actual airflow (m³/min)', 'التدفق الفعلي (م³/د)'),
                    self::column('design', 'Design airflow (m³/min)', 'التدفق التصميمي (م³/د)', 'number', 0, null, 1),
                    self::computed('deviation', 'Deviation (%)', 'الانحراف (%)'),
                ], 40, 8),
                self::field('remarks', 'Remarks', 'ملاحظات', 'longtext'),
            ],
            'reply' => [self::resultChoice(), self::field('comments', 'Comments', 'ملاحظات', 'longtext')],
        ], self::qcSignatures());
    }

    /**
     * A request to inspect an activity, answered with an accept / reject / hold checklist.
     *
     * @param  list<array{0:array{0:string,1:string},1:list<array{0:string,1:string,2:string}>}>  $groups
     * @return array<string,mixed>
     */
    private static function activityChecklist(string $type, string $code, int $number, string $en, string $ar, array $groups): array
    {
        $items = [];
        foreach ($groups as [$group, $lines]) {
            foreach ($lines as [$key, $itemEn, $itemAr]) {
                $items[] = self::item($key, $itemEn, $itemAr, ['en' => $group[0], 'ar' => $group[1]]);
            }
        }

        return self::form($type, $code, $number, $en, $ar, 'contractor', 'consultant', false, [
            'content' => [
                ...self::qcHeader(),
                self::field('description', 'Description of work', 'وصف الأعمال', 'longtext', ['required' => true]),
            ],
            'reply' => [
                self::checklist('checks', 'Inspection', 'الفحص', $items, self::acceptRejectHold()),
                self::resultChoice(),
                self::field('comments', 'Remarks', 'ملاحظات', 'longtext'),
            ],
        ], self::qcSignatures());
    }

    /** @return array<string,mixed> */
    private static function mortarCubeTest(): array
    {
        return self::form('mortar-cube-test', 'MCT', 52, 'Mortar Cube Test Results', 'نتائج اختبار مكعبات المونة', 'contractor', 'consultant', false, [
            'content' => [
                self::field('building', 'Building', 'المبنى', 'text', ['max' => 120]),
                self::field('material', 'Specified material', 'الخامة المحددة', 'text', ['max' => 200]),
                self::field('area', 'Area', 'المنطقة', 'text', ['max' => 200]),
                self::field('drawingRef', 'Drawing reference', 'مرجع اللوحة', 'text', ['max' => 120]),
                self::workItem(),
                self::field('waterTemp', 'Water temp. (°C)', 'حرارة المياه (°م)', 'number', ['max' => 100, 'decimals' => 1]),
                self::field('ambientTemp', 'Ambient temp. (°C)', 'حرارة الجو (°م)', 'number', ['max' => 100, 'decimals' => 1]),
                self::field('mixingTime', 'Mixing time', 'زمن الخلط', 'text', ['max' => 40]),
                self::field('mortarDate', 'Date of mortar', 'تاريخ المونة', 'date', ['required' => true]),
                self::field('testDate', 'Date of test', 'تاريخ الاختبار', 'date', ['required' => true]),
                self::choice('age', 'Age of cubes', 'عمر المكعبات', [
                    self::option('3', '3 days', '٣ أيام'), self::option('7', '7 days', '٧ أيام'), self::option('28', '28 days', '٢٨ يوم'),
                ], false, true),
                self::table('cubes', 'Cubes', 'المكعبات', [
                    self::column('cubeNo', 'Cube no.', 'رقم المكعب', 'text', 20),
                    self::column('length', 'Length (mm)', 'الطول (مم)', 'number', 0, null, 1),
                    self::column('width', 'Width (mm)', 'العرض (مم)', 'number', 0, null, 1),
                    self::column('height', 'Height (mm)', 'الارتفاع (مم)', 'number', 0, null, 1),
                    self::computed('area', 'Area (mm²)', 'المساحة (مم²)'),
                    self::column('weight', 'Weight (g)', 'الوزن (جم)', 'number', 0, null, 1),
                    self::computed('density', 'Density (g/cm³)', 'الكثافة (جم/سم³)'),
                    self::column('load', 'Failing load (kN)', 'حمل الكسر (ك.ن)', 'number', 0, null, 1),
                    self::computed('strength', 'Strength (N/mm²)', 'مقاومة الضغط (ن/مم²)'),
                    self::column('failureType', 'Type of failure', 'نوع الكسر', 'text', 60),
                ], 30, 6),
            ],
            'reply' => [self::resultChoice(), self::field('comments', 'Notes', 'ملاحظات', 'longtext')],
        ], [
            self::signature('Lab technician', 'فني المعمل', 'content'),
            self::signature('Consultant', 'الاستشاري', 'reply'),
        ]);
    }

    /** @return array<string,mixed> */
    private static function sieveAnalysis(): array
    {
        return self::form('sieve-analysis', 'SVA', 53, 'Sieve Analysis', 'التحليل المنخلي', 'contractor', 'consultant', false, [
            'content' => [
                self::field('material', 'Material', 'الخامة', 'text', ['required' => true, 'max' => 200]),
                self::field('source', 'Source', 'المصدر', 'text', ['max' => 200]),
                self::field('supplier', 'Supplier', 'المورد', 'text', ['max' => 200]),
                self::workItem(),
                self::field('sampleNo', 'Sample no.', 'رقم العينة', 'text', ['max' => 40]),
                self::field('samplingDate', 'Sampling date', 'تاريخ أخذ العينة', 'date'),
                self::field('analysisDate', 'Date of analysis', 'تاريخ التحليل', 'date', ['required' => true]),
                self::field('dryWeight', 'Dry sample weight (g)', 'وزن العينة الجافة (جم)', 'number', ['max' => 1000000, 'decimals' => 1]),
                self::field('washedWeight', 'Dry weight after wash (g)', 'الوزن الجاف بعد الغسيل (جم)', 'number', ['max' => 1000000, 'decimals' => 1]),
                self::field('moisture', 'Moisture (%)', 'نسبة الرطوبة (%)', 'number', ['max' => 100, 'decimals' => 1]),
                self::table('sieves', 'Sieves', 'المناخل', [
                    self::column('sieve', 'Sieve size', 'مقاس المنخل', 'text', 40),
                    self::column('retained', 'Weight retained (g)', 'الوزن المحجوز (جم)', 'number', 0, null, 1),
                    self::column('cumulativeRetained', 'Cumulative retained (%)', 'المحجوز التراكمي (%)', 'number', 0, null, 1),
                    self::computed('passing', 'Passing (%)', 'المار (%)'),
                    self::column('specMin', 'Spec. min (%)', 'المواصفة من (%)', 'number', 0, null, 1),
                    self::column('specMax', 'Spec. max (%)', 'المواصفة إلى (%)', 'number', 0, null, 1),
                ], 20, 12),
                self::field('remarks', 'Remarks', 'ملاحظات', 'longtext'),
            ],
            'reply' => [self::resultChoice(), self::field('comments', 'Comments', 'ملاحظات', 'longtext')],
        ], self::qcSignatures());
    }

    /** @return array<string,mixed> */
    private static function fieldDensity(): array
    {
        return self::form('field-density', 'FDT', 54, 'Compaction Test (Modified Proctor / Field Density)', 'اختبار الدمك (بروكتور المعدل / الكثافة الحقلية)', 'contractor', 'consultant', false, [
            'content' => [
                self::field('location', 'Location', 'الموقع', 'text', ['required' => true, 'max' => 200]),
                self::workItem(),
                self::field('layer', 'Layer / level', 'الطبقة / المنسوب', 'text', ['max' => 60]),
                self::field('testDate', 'Date of test', 'تاريخ الاختبار', 'date', ['required' => true]),
                self::field('maxDryDensity', 'Max. dry density — Proctor (g/cm³)', 'أقصى كثافة جافة — بروكتور (جم/سم³)', 'number', ['required' => true, 'max' => 10, 'decimals' => 3]),
                self::field('optimumMoisture', 'Optimum moisture (%)', 'الرطوبة المثلى (%)', 'number', ['max' => 100, 'decimals' => 1]),
                self::field('requiredCompaction', 'Required compaction (%)', 'نسبة الدمك المطلوبة (%)', 'number', ['max' => 110, 'decimals' => 1]),
                self::table('tests', 'Field tests', 'الاختبارات الحقلية', [
                    self::column('testNo', 'Test no.', 'رقم الاختبار', 'text', 20),
                    self::column('point', 'Point / station', 'النقطة / المحطة', 'text', 60),
                    self::column('fieldDryDensity', 'Field dry density (g/cm³)', 'الكثافة الجافة الحقلية (جم/سم³)', 'number', 0, null, 3),
                    self::column('fieldMoisture', 'Moisture (%)', 'الرطوبة (%)', 'number', 0, null, 1),
                    self::computed('compaction', 'Compaction (%)', 'نسبة الدمك (%)'),
                ], 30, 8),
                self::field('remarks', 'Remarks', 'ملاحظات', 'longtext'),
            ],
            'reply' => [self::resultChoice(), self::field('comments', 'Comments', 'ملاحظات', 'longtext')],
        ], self::qcSignatures());
    }

    /** @return array<string,mixed> */
    private static function excavationPermit(): array
    {
        $ready = [self::option('ready', 'Ready', 'جاهزة'), self::option('not-ready', 'Not ready', 'غير جاهزة')];
        $yesNoNa = [self::option('yes', 'Yes', 'نعم'), self::option('no', 'No', 'لا'), self::option('not-needed', 'Not needed', 'لا يحتاج')];
        $available = [
            self::option('available', 'Available', 'متوفر'), self::option('insufficient', 'Insufficient', 'غير كافٍ'),
            self::option('not-available', 'Not available', 'غير متوفر'),
        ];

        return self::form('excavation-permit', 'EXP', 55, 'Excavation Permit Request', 'طلب إذن حفر', 'contractor', 'consultant', false, [
            'content' => [
                self::field('location', 'Location', 'الموقع / المكان', 'text', ['required' => true, 'max' => 200]),
                self::field('street', 'Street / drawing', 'الشارع / المخطط', 'text', ['max' => 200]),
                self::workItem(),
                self::field('lineLength', 'Length of line (m)', 'طول الخط (م)', 'number', ['max' => 1000000, 'decimals' => 1]),
                self::field('proposedDate', 'Proposed start', 'تاريخ البدء المقترح', 'date', ['required' => true]),
                self::field('description', 'Description of excavation', 'وصف أعمال الحفر', 'longtext'),
            ],
            'reply' => [
                self::checklist('requirements', 'Contractor\'s compliance with the requirements', 'مدى تطبيق المقاول للمتطلبات', [
                    self::item('permit', 'Work permit from the authority', 'رخصة العمل من الجهة المختصة', null, $ready),
                    self::item('traffic-plan', 'Traffic management plan submitted', 'تقديم مخطط التحكم المروري', null, $yesNoNa),
                    self::item('safety-equipment', 'Safety and protection equipment for workers', 'معدات ولوازم السلامة للعمال', null, $available),
                    self::item('walkways', 'Pedestrian walkways and vehicle crossings', 'ممرات وجسور المشاة وعبارات السيارات', null, $available),
                    self::item('ladders', 'Access and exit ladders', 'سلالم النزول والخروج', null, $available),
                    self::item('shoring-design', 'Trench shoring design submitted', 'تقديم تصميم تدعيم الخندق', null, $yesNoNa),
                ], $yesNoNa),
                self::choice('shoringType', 'Approved shoring', 'نوع التدعيم المعتمد', [
                    self::option('trench-box', 'Trench boxes', 'صناديق حماية'), self::option('props', 'Props', 'سواند'),
                    self::option('sloping', 'Sloping', 'ميل (انحدار)'), self::option('other', 'Other', 'أخرى'),
                    self::option('none-needed', 'Not required', 'لا يتطلب'),
                ]),
                self::choice('decision', 'Decision', 'القرار', [
                    self::option('proceed', 'No objection — excavation may start', 'لا مانع من البدء بالحفر'),
                    self::option('refused', 'Not approved — requirements incomplete', 'لا نوافق لعدم استكمال الاشتراطات'),
                ], false, true),
                self::field('comments', 'Notes and recommendations', 'الملاحظات والتوصيات', 'longtext'),
            ],
        ], [
            self::signature('Contractor project manager', 'مدير المشروع للمقاول', 'content'),
            self::signature('Consultant supervising engineer', 'المهندس المشرف للاستشاري', 'reply'),
            self::signature('Consultant project manager', 'مدير المشروع للاستشاري', null),
        ]);
    }

    /** @return array<string,mixed> */
    private static function dailyWorkProgramme(): array
    {
        return self::form('daily-work-programme', 'DWP', 56, 'Daily Work Programme', 'برنامج العمل اليومي', 'contractor', null, false, [
            'content' => [
                self::field('programmeDate', 'Date', 'التاريخ', 'date', ['required' => true]),
                self::table('rows', 'Work planned', 'الأعمال المخططة', [
                    self::column('location', 'Location', 'موقع العمل', 'text', 120),
                    self::column('part', 'Part in progress', 'الجزء الجاري العمل به', 'text', 120),
                    self::column('workType', 'Type of work', 'نوع العمل', 'text', 120),
                    self::column('start', 'Start time', 'وقت البداية', 'time'),
                    self::column('notes', 'Notes', 'ملاحظات', 'text', 200),
                ], 30, 8, true),
                self::note('notice', 'The programme is to be submitted 24 hours before starting any section.', 'يقدم برنامج العمل قبل ٢٤ ساعة من البدء بأي قسم.'),
            ],
        ], [
            self::signature('Contractor project manager', 'مدير المشروع للمقاول', 'content'),
            self::signature('Consultant project manager', 'مدير المشروع للاستشاري', null),
        ]);
    }

    /**
     * Change request raised on site (spec 344): the contractor describes a change of scope and its estimated cost and
     * time; the consultant answers proceed to a variation order, more information, or rejected. "Proceed" only opens
     * the existing variation order proposal with these details filled in; the variation order rules are unchanged.
     *
     * @return array<string,mixed>
     */
    private static function scopeChangeRequest(): array
    {
        return self::form('scope-change-request', 'CHR', 57, 'Change Request', 'طلب تغيير', 'contractor', 'consultant', false, [
            'content' => [
                self::field('title', 'Change', 'التغيير', 'text', ['required' => true, 'max' => 200]),
                self::choice('reason', 'Reason', 'السبب', [
                    self::option('owner-request', 'Owner request', 'طلب المالك'),
                    self::option('design-change', 'Design change', 'تعديل التصميم'),
                    self::option('site-condition', 'Site condition', 'ظروف الموقع'),
                    self::option('error-omission', 'Error or omission in documents', 'خطأ أو سهو في المستندات'),
                    self::option('authority', 'Authority requirement', 'اشتراطات الجهات'),
                    self::option('other', 'Other', 'أخرى'),
                ], false, true),
                self::workItem(),
                self::field('description', 'Description of the change', 'وصف التغيير', 'longtext', ['required' => true]),
                self::field('drawingRef', 'Drawing / instruction reference', 'مرجع اللوحة / التعليمات', 'text', ['max' => 200]),
                self::field('estimatedCost', 'Estimated cost (EGP)', 'التكلفة التقديرية (جنيه)', 'number', ['max' => 1000000000, 'decimals' => 2]),
                self::field('timeImpactDays', 'Estimated time impact (days)', 'الأثر الزمني التقديري (يوم)', 'number', ['max' => 3650]),
            ],
            'reply' => [
                self::choice('decision', 'Consultant decision', 'قرار الاستشاري', [
                    self::option('proceed', 'Proceed to a variation order', 'يحال لأمر تغيير'),
                    self::option('more-information', 'More information needed', 'مطلوب معلومات إضافية'),
                    self::option('rejected', 'Rejected', 'مرفوض'),
                ], false, true),
                self::field('comments', 'Comments', 'الملاحظات', 'longtext'),
            ],
        ], [
            self::signature('Contractor', 'المقاول', 'content'),
            self::signature('Consultant', 'الاستشاري', 'reply'),
        ]);
    }

    /** @return list<array<string,mixed>> */
    private static function qcHeader(): array
    {
        return [
            self::field('building', 'Building', 'المبنى', 'text', ['max' => 120]),
            self::field('location', 'Location / area', 'الموقع / المنطقة', 'text', ['required' => true, 'max' => 200]),
            self::field('drawingRef', 'Drawing reference', 'مرجع اللوحة', 'text', ['max' => 120]),
            self::workItem(),
            self::field('inspectionDate', 'Inspection date', 'تاريخ الفحص', 'date', ['required' => true]),
        ];
    }

    /** @return list<array<string,mixed>> */
    private static function qcSignatures(): array
    {
        return [
            self::signature('Contractor representative', 'مندوب المقاول', 'content'),
            self::signature('Contractor QC inspector', 'مراقب الجودة للمقاول', null),
            self::signature('Consultant', 'الاستشاري', 'reply'),
        ];
    }
}
