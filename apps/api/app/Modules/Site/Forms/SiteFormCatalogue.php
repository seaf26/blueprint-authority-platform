<?php

namespace App\Modules\Site\Forms;

/**
 * The AMC paper site forms the owner asked the system to match (owner request 2026-12-08, folder "format amc").
 * Each form type says which party opens it, which party answers it (if any), whether the opener closes it, and the
 * fields of each part. The web app draws the fill-in screen and the printed A4 sheet from these definitions, so the
 * labels are kept here in English and Arabic.
 *
 * Field kinds: text, longtext, date, time, number, choice (single or multiple), counts (a row of numbers with a
 * total), table (rows of columns; a "computed" column is worked out on screen and never stored), checklist (fixed
 * items, each with a result and a remark) and note (fixed printed wording, no value).
 */
final class SiteFormCatalogue
{
    use SiteFormBuilders;

    /** @var array<string,array<string,mixed>>|null */
    private static ?array $forms = null;

    /** @return array<string,array<string,mixed>> */
    public static function all(): array
    {
        return self::$forms ??= self::build();
    }

    /** @return array<string,mixed>|null */
    public static function find(string $type): ?array
    {
        return self::all()[$type] ?? null;
    }

    /** @return array<string,array<string,mixed>> */
    private static function build(): array
    {
        $forms = [
            self::inspectionDailyReport(),
            self::materialSubmittal(),
            self::transmittal(),
            self::workOutsideHours(),
            self::pourPermit(),
            self::noticeOfCommencement(),
            self::fieldMemorandum(),
            self::siteInstruction(),
            self::offSiteInspection(),
            self::materialDeliveryInspection(),
            self::preConcreteInspection(),
            self::postConcreteInspection(),
            self::mepClearance(),
            self::plasteringInspection(),
            self::finishedWorkInspection(),
            self::completedActivityInspection(),
            self::castingReport(),
            self::cubeTestReport(),
            self::cubeDeliveryNote(),
            ...SiteFormCatalogueQuality::forms(),
        ];
        $byType = [];
        foreach ($forms as $form) {
            $byType[$form['type']] = $form;
        }

        return $byType;
    }

    // ---- 3: Inspection Daily Report (consultant) ----

    /** @return array<string,mixed> */
    private static function inspectionDailyReport(): array
    {
        return self::form('inspection-daily-report', 'IDR', 3, 'Inspection Daily Report', 'تقرير الفحص اليومي', 'consultant', null, false, [
            'content' => [
                self::field('reportDate', 'Date', 'التاريخ', 'date', ['required' => true]),
                self::field('inspectionTime', 'Inspection time', 'وقت الفحص', 'time'),
                self::field('reportRating', 'Report rating', 'تقييم التقرير', 'text', ['max' => 80]),
                self::choice('discipline', 'Discipline', 'القسم', self::disciplines4(), true),
                self::field('temperature', 'Temperature', 'الحرارة', 'text', ['max' => 20]),
                self::field('humidity', 'Humidity', 'الرطوبة', 'text', ['max' => 20]),
                self::choice('weather', 'Weather', 'الطقس', [
                    self::option('clear', 'Clear', 'واضح'), self::option('rainy', 'Rainy', 'ممطر'), self::option('hot', 'Hot', 'حار'),
                    self::option('cold', 'Cold', 'بارد'), self::option('warm', 'Warm', 'دافئ'),
                ]),
                self::choice('siteCondition', 'Site condition', 'حالة الموقع', [
                    self::option('clear', 'Clear', 'واضح'), self::option('disturbed', 'Disturbed', 'منقلب'),
                    self::option('not-clean', 'Not clean', 'غير نقي'), self::option('other', 'Other', 'أخرى'),
                ]),
                self::counts('labour', 'Labour on site', 'العمالة بالموقع', [
                    self::cell('contractor', 'Contractor', 'المقاول'), self::cell('supervision', 'Supervision', 'الإشراف'),
                    self::cell('skilled', 'Skilled labour', 'العمالة الماهرة'), self::cell('unskilled', 'Unskilled labour', 'عمالة عادية'),
                    self::cell('other', 'Other', 'أخرى'),
                ]),
                self::table('subcontractors', 'Subcontractors', 'مقاولين باطن', [
                    self::column('name', 'Subcontractor', 'مقاول الباطن'), self::column('count', 'NOS', 'العدد', 'number'),
                ], 20, 4),
                self::table('equipment', 'Equipment', 'المعدات', [
                    self::column('name', 'Equipment', 'المعدة'), self::column('count', 'NOS', 'العدد', 'number'),
                ], 20, 4),
                self::table('others', 'Other', 'أخرى', [
                    self::column('name', 'Item', 'البند'), self::column('count', 'NOS', 'العدد', 'number'),
                ], 20, 4),
                self::field('inspectionLocation', 'Inspection location', 'موقع الفحص', 'longtext', ['required' => true]),
                self::field('deliveries', 'Important deliveries', 'توريدات هامة', 'longtext'),
                self::field('workStatus', 'Work status and performance', 'حالة العمل والأداء', 'longtext'),
                self::field('notesAction', 'Notes and action', 'ملاحظات والتصرف', 'longtext'),
            ],
        ], [
            self::signature('Consultant inspector', 'مهندس الإشراف', 'content'),
            self::signature('Resident engineer', 'المهندس المقيم', null),
        ]);
    }

    // ---- request → consultant decision ----

    /** @return array<string,mixed> */
    private static function materialSubmittal(): array
    {
        return self::form('material-submittal', 'MSF', 7, 'Material Submittal Form', 'طلب اعتماد خامات', 'contractor', 'consultant', false, [
            'content' => [
                self::field('subject', 'Subject', 'الموضوع', 'text', ['required' => true]),
                self::choice('documentType', 'Document type', 'نوع المستند', [
                    self::option('contractor-document', 'Contractor document', 'مستند المقاول'),
                    self::option('material', 'Material', 'الخامات'), self::option('sample', 'Sample', 'العينة'),
                ], true),
                self::field('details', 'Details', 'التفاصيل', 'longtext', ['required' => true]),
                self::table('items', 'Submitted items', 'البنود المقدمة', [
                    self::column('description', 'Description', 'البيان / الوصف'),
                    self::column('manufacturer', 'Manufacturer / origin', 'المصنع / بلد الصنع'),
                    self::column('specCode', 'Spec. ref.', 'رمز المواصفات', 'text', 80),
                    self::column('boqCode', 'BOQ ref.', 'رمز المقايسة', 'text', 80),
                    self::column('copies', 'Copies', 'عدد النسخ', 'number'),
                ], 30, 4),
            ],
            'reply' => [
                self::field('reviewDate', 'Review date', 'تاريخ المراجعة', 'date'),
                self::decision4(),
                self::field('comments', 'Consultant comments', 'ملاحظات الاستشاري', 'longtext'),
            ],
        ], [
            self::signature('Contractor project manager', 'مدير المشروع للمقاول', 'content'),
            self::signature('Consultant engineer', 'المهندس الاستشاري', 'reply'),
            self::signature('Supervision team leader', 'قائد طاقم الإشراف', null),
        ]);
    }

    /** @return array<string,mixed> */
    private static function transmittal(): array
    {
        return self::form('transmittal', 'TS', 29, 'Transmittal', 'خطاب تسليم مستندات', 'contractor', 'consultant', false, [
            'content' => [
                self::field('documentsSubmitted', 'Documents submitted', 'المستندات المقدمة', 'text', ['required' => true]),
                self::field('issueNo', 'Issue no.', 'الإصدار رقم', 'text', ['max' => 40]),
                self::choice('attachments', 'Attachments', 'المرفقات', [
                    self::option('technical-report', 'Technical report', 'تقرير فني'), self::option('schedules', 'Schedules', 'جداول'),
                    self::option('specifications', 'Specifications', 'مواصفات'), self::option('quantities', 'Quantities', 'حصر كميات'),
                    self::option('other', 'Other', 'أخرى'),
                ], true),
                self::choice('purpose', 'Purpose of submission', 'الغرض من التقديم', [
                    self::option('information', 'Information', 'معلومات'), self::option('review', 'Review', 'مراجعة'),
                    self::option('resubmission', 'Resubmission', 'إعادة تقديم'), self::option('advice', 'Advice', 'نصيحة'),
                    self::option('coordination', 'Coordination', 'تنسيق'), self::option('other', 'Other', 'أخرى'),
                ], true),
                self::table('items', 'Contents', 'المحتويات', [
                    self::column('description', 'Description of contents', 'وصف المحتويات'),
                    self::column('documentName', 'Document name', 'اسم المستندات'),
                    self::column('revision', 'Revision', 'الإصدار', 'text', 20),
                    self::column('count', 'Count', 'عدد المحتويات', 'number'),
                ], 30, 5),
                self::choice('copyType', 'Copy type', 'نوع النسخة', [
                    self::option('hard', 'Hard copy', 'نسخة ورقية'), self::option('electronic', 'Electronic copy', 'نسخة إلكترونية'),
                ], true),
            ],
            'reply' => [
                self::decision4(),
                self::field('comments', 'Consultant notes', 'ملاحظات الاستشاري', 'longtext'),
            ],
        ], [
            self::signature('Contractor', 'المقاول', 'content'),
            self::signature('Consultant', 'الاستشاري', 'reply'),
        ]);
    }

    /** @return array<string,mixed> */
    private static function workOutsideHours(): array
    {
        return self::form('work-outside-hours', 'OTR', 12, 'Contractor Request to Work Outside Normal Working Hours', 'طلب مقاول للعمل بعد ساعات العمل الرسمية', 'contractor', 'consultant', false, [
            'content' => [
                self::table('works', 'Works', 'الأعمال', [
                    self::column('description', 'Description of work', 'وصف العمل'),
                    self::column('location', 'Location', 'الموقع', 'text', 160),
                    self::column('engineer', 'Engineer in charge', 'المهندس المسؤول', 'text', 120),
                    self::column('workDate', 'Date', 'تاريخ العمل', 'date'),
                    self::column('extraHours', 'Extra hours', 'الساعات الزيادة', 'text', 40),
                ], 20, 4, true),
                self::field('reason', 'Reason for the time requested', 'سبب الوقت المطلوب', 'longtext', ['required' => true]),
            ],
            'reply' => [
                self::choice('approved', 'Request approved', 'الموافقة على الطلب', self::yesNo(), false, true),
                self::field('comments', 'Site consultant notes', 'ملاحظات استشاري الموقع', 'longtext'),
                self::table('staff', 'Consultant staff assigned', 'العاملين بالاستشاري', [
                    self::column('role', 'Position', 'الوظيفة', 'text', 120),
                    self::column('name', 'Name', 'الاسم', 'text', 120),
                    self::column('from', 'From', 'من', 'time'),
                    self::column('to', 'To', 'إلى', 'time'),
                    self::column('officialHours', 'Official hours', 'الساعات الرسمية', 'text', 40),
                ], 20, 4),
            ],
        ], [
            self::signature('Contractor', 'توقيع المقاول', 'content'),
            self::signature('Consultant engineer', 'مهندس الاستشاري', 'reply'),
            self::signature('Contractor receipt', 'استلام المقاول', null),
        ], ['owner', 'consultant', 'contractor']);
    }

    /** @return array<string,mixed> */
    private static function pourPermit(): array
    {
        return self::form('pour-permit', 'PP', 20, 'Pour Permit Request', 'طلب تصريح بالصب', 'contractor', 'consultant', false, [
            'content' => [
                self::choice('concreteType', 'Concrete type', 'نوع الخرسانة', [
                    self::option('plain', 'Plain', 'عادية'), self::option('reinforced', 'Reinforced', 'مسلحة'),
                ], false, true),
                self::choice('elementType', 'Element type', 'نوع العنصر', [
                    self::option('footings', 'Footings', 'قواعد'), self::option('ground-beams', 'Ground beams', 'سملات'),
                    self::option('columns', 'Columns', 'أعمدة'), self::option('beams-slabs', 'Beams and slabs', 'كمر وبلاطات'),
                ], true, true),
                self::field('location', 'Element location and sketch', 'موقع العنصر والكروكي', 'longtext', ['required' => true]),
                self::workItem(),
                self::field('volume', 'Concrete volume (m³)', 'كمية الخرسانة (م٣)', 'number', ['max' => 100000, 'decimals' => 2]),
                self::field('proposedDate', 'Proposed pour date', 'موعد الصب المقترح', 'date', ['required' => true]),
                self::field('proposedTime', 'Proposed time', 'الساعة', 'time'),
            ],
            'reply' => [
                self::checklist('readiness', 'Readiness check', 'مراجعة الجاهزية', [
                    self::item('formwork-strength', 'Formwork strengthening', 'تقوية الشدة'),
                    self::item('reinforcement', 'Reinforcement steel', 'حديد التسليح'),
                    self::item('electrical', 'Electrical works', 'أعمال الكهرباء'),
                    self::item('mechanical', 'Mechanical works', 'أعمال الميكانيكا'),
                    self::item('levels-dimensions', 'Formwork levels and dimensions', 'مناسيب وأبعاد الشدة الخشبية'),
                ], [self::option('ready', 'Ready', 'جاهز'), self::option('not-ready', 'Not ready', 'غير جاهز')]),
                self::choice('decision', 'Decision', 'القرار', [
                    self::option('permitted', 'Pouring permitted', 'يصرح بالصب'),
                    self::option('not-permitted', 'Pouring not permitted', 'لا يصرح بالصب'),
                ], false, true),
                self::field('cubes', 'Number of 15 cm cubes to take', 'عدد المكعبات ١٥ سم', 'number', ['max' => 1000]),
                self::field('reasons', 'Reasons', 'الأسباب', 'longtext'),
            ],
        ], [
            self::signature('Contractor engineer', 'مهندس المقاول', 'content'),
            self::signature('Consultant office engineer', 'مهندس المكتب الاستشاري', 'reply'),
            self::signature('Project manager', 'مدير المشروع', null),
            self::signature('Supervision team officer', 'ضابط طاقم الإشراف', null),
        ]);
    }

    /** @return array<string,mixed> */
    private static function noticeOfCommencement(): array
    {
        return self::form('notice-of-commencement', 'NCI', 5, 'Notice of Commencement of Installation', 'تعهد بالبدء في العمل', 'contractor', null, false, [
            'content' => [
                self::note('pledge', 'We will start the following works according to the time schedule.', 'نتعهد بالبدء في الأعمال التالية طبقاً للبرنامج الزمني.'),
                self::table('works', 'Works', 'الأعمال', [
                    self::column('description', 'Description of operation', 'وصف العملية'),
                    self::column('location', 'Location', 'الموقع', 'text', 160),
                    self::column('startDate', 'Start date', 'تاريخ البدء', 'date'),
                ], 40, 12, true),
            ],
        ], [
            self::signature('Contractor — company stamp and signature', 'ختم الشركة والتوقيع — مقاول المشروع', 'content'),
        ], ['owner', 'consultant', 'other']);
    }

    // ---- consultant issues → contractor replies (→ consultant closes) ----

    /** @return array<string,mixed> */
    private static function fieldMemorandum(): array
    {
        return self::form('field-memorandum', 'FM', 10, 'Field Memorandum', 'ملاحظات الموقع', 'consultant', 'contractor', true, [
            'content' => [
                self::field('subject', 'Subject', 'الموضوع', 'text', ['required' => true]),
                self::field('body', 'Memorandum', 'نص الملاحظة', 'longtext', ['required' => true]),
                self::note('reply-within', 'The contractor shall reply within two days.', 'على المقاول الرد خلال يومين.'),
            ],
            'reply' => [
                self::field('contractorReply', 'Contractor reply', 'رد المقاول', 'longtext', ['required' => true]),
            ],
            'close' => [
                self::choice('outcome', 'Consultant decision', 'قرار الاستشاري', self::acceptedNot(), false, true),
                self::field('notes', 'Notes', 'ملاحظات', 'longtext'),
            ],
        ], [
            self::signature('Consultant', 'الاستشاري', 'content'),
            self::signature('Contractor', 'المقاول', 'reply'),
            self::signature('Consultant closing', 'إغلاق الاستشاري', 'close'),
        ], ['owner', 'contractor', 'other']);
    }

    /** @return array<string,mixed> */
    private static function siteInstruction(): array
    {
        return self::form('site-instruction', 'SIP', 11, 'Site Instruction', 'تعليمات الموقع', 'consultant', 'contractor', false, [
            'content' => [
                self::field('visitDate', 'Site visit date', 'تاريخ زيارة الموقع', 'date'),
                self::field('contractorEngineer', 'Contractor engineer', 'مهندس المقاول', 'text', ['max' => 120]),
                self::field('subject', 'Subject', 'الموضوع', 'text', ['required' => true]),
                self::field('location', 'Location', 'الموقع', 'text', ['max' => 200]),
                self::field('instructions', 'Consultant instructions', 'تعليمات الاستشاري', 'longtext', ['required' => true]),
            ],
            'reply' => [
                self::field('contractorNotes', 'Contractor acknowledgement / notes', 'استلام وملاحظات المقاول', 'longtext'),
            ],
        ], [
            self::signature('Consultant engineer', 'المهندس الاستشاري', 'content'),
            self::signature('Contractor', 'المقاول', 'reply'),
            self::signature('Supervision team leader', 'قائد طاقم الإشراف', null),
        ]);
    }

    /** @return array<string,mixed> */
    private static function offSiteInspection(): array
    {
        return self::form('off-site-inspection', 'OSI', 9, 'Off-Site Inspection Report', 'تقرير فحص خارج الموقع', 'consultant', null, false, [
            'content' => [
                self::field('inspectionDate', 'Inspection date', 'تاريخ الفحص', 'date', ['required' => true]),
                self::field('subject', 'Subject', 'الموضوع', 'text', ['required' => true]),
                self::field('supplier', 'Contractor / supplier', 'المقاول / المورد', 'text', ['max' => 200]),
                self::field('attendees', 'Attendees', 'الحضور', 'longtext'),
                self::field('scope', 'Items to inspect', 'المطلوب فحصه', 'longtext'),
                self::field('specRef', 'Specification reference', 'مرجع المواصفات', 'text', ['max' => 200]),
                self::field('notes', 'Notes', 'الملاحظات', 'longtext'),
            ],
        ], [
            self::signature('Consultant', 'الاستشاري', 'content'),
        ], ['consultant', 'contractor', 'other']);
    }

    /** @return array<string,mixed> */
    private static function materialDeliveryInspection(): array
    {
        return self::form('material-delivery-inspection', 'MDI', 8, 'Material Delivery Inspection Report', 'طلب فحص خامات', 'contractor', 'consultant', false, [
            'content' => [
                self::field('codeNo', 'Code no.', 'رقم الكود', 'text', ['max' => 60]),
                self::workItem(),
                self::field('approvalRef', 'Material approval ref.', 'الموافقة على الخامات', 'text', ['max' => 120]),
                self::field('source', 'Material source', 'مصدر الخامات', 'text', ['max' => 200]),
                self::field('description', 'Description of delivered material', 'وصف الخامات الموردة', 'longtext', ['required' => true]),
                self::field('supplier', 'Supplier', 'المورد', 'text', ['max' => 200]),
                self::field('receivedDate', 'Date received', 'تاريخ الاستلام', 'date'),
                self::field('storage', 'Storage location', 'موقع التخزين', 'text', ['max' => 200]),
            ],
            'reply' => [
                self::checklist('results', 'Inspection results', 'نتائج الفحص', [
                    self::item('full-inspection', 'Full inspection carried out', 'تم الفحص الشامل'),
                    self::item('details-correct', 'Details correct (type, size, weight, quantity)', 'البيانات صحيحة (النوع، المقاس، الوزن، الكمية)'),
                    self::item('matches-approval', 'Matches the approved material', 'مطابقة للاعتماد السابق'),
                ], self::yesNo()),
                self::field('inspectionNotes', 'Inspection notes', 'ملاحظات الفحص', 'longtext'),
                self::choice('acceptance', 'Material', 'الخامات', self::acceptedNot()),
                self::choice('decision', 'Consultant decision', 'قرار الاستشاري', [
                    self::option('approved', 'Approved', 'موافق'),
                    self::option('approved-with-comments', 'Approved with comments', 'موافق مع ملاحظات'),
                    self::option('not-approved', 'Not approved', 'غير موافق'),
                ], false, true),
            ],
        ], [
            self::signature('Contractor', 'المقاول', 'content'),
            self::signature('Consultant engineer', 'مهندس الاستشاري', 'reply'),
        ]);
    }

    // ---- checklist inspections: contractor asks, consultant inspects ----

    /** @return array<string,mixed> */
    private static function preConcreteInspection(): array
    {
        $okNot = self::okNot();

        return self::form('pre-concrete-inspection', 'PCTR', 21, 'Pre-Concrete Inspection Report', 'تقرير فحص ما قبل الصب', 'contractor', 'consultant', false, [
            'content' => [
                self::field('inspectionCode', 'Inspection code', 'كود الفحص', 'text', ['max' => 60]),
                self::workItem(),
                self::table('drawings', 'Drawings', 'اللوحات', [
                    self::column('drawingNo', 'Drawing no.', 'رقم اللوحة', 'text', 80),
                    self::column('revision', 'Revision', 'Revision', 'text', 20),
                    self::column('bbsNo', 'Bending schedule no.', 'Bending Schedule No.', 'text', 80),
                    self::column('bbsRevision', 'Revision', 'Revision', 'text', 20),
                ], 12, 4),
                self::field('location', 'Location', 'الموقع', 'text', ['required' => true, 'max' => 200]),
                self::field('level', 'Level', 'المستوى', 'text', ['max' => 80]),
                self::field('castDate', 'Pour date', 'تاريخ الصبة', 'date'),
                self::field('concreteGrade', 'Concrete grade', 'رتبة الخرسانة', 'text', ['max' => 40]),
                self::field('volume', 'Volume (m³)', 'الكمية (م٣)', 'number', ['max' => 100000, 'decimals' => 2]),
            ],
            'reply' => [
                self::checklist('checks', 'Inspection', 'الفحص', [
                    self::item('line', 'Line', 'الخط', self::group('Setting out / survey')),
                    self::item('position', 'Position', 'الموقع', self::group('Setting out / survey')),
                    self::item('level', 'Level', 'المنسوب', self::group('Setting out / survey')),
                    self::item('bar-sizes', 'Bar sizes and spacing', 'أقطار ومسافات الحديد', self::group('Reinforcement')),
                    self::item('cover', 'Concrete cover', 'الغطاء الخرساني', self::group('Reinforcement')),
                    self::item('laps', 'Laps and anchorage', 'الوصلات والتثبيت', self::group('Reinforcement')),
                    self::item('rebar-clean', 'Steel cleanliness', 'نظافة الحديد', self::group('Reinforcement')),
                    self::item('cleanliness', 'Cleanliness', 'النظافة', self::group('Formwork')),
                    self::item('category', 'Category', 'الفئة', self::group('Formwork')),
                    self::item('joints', 'Joints and waterstops', 'الفواصل وموانع التسرب', self::group('Formwork')),
                    self::item('tolerances', 'Tolerances / dimensions', 'التفاوتات / الأبعاد', self::group('Formwork')),
                    self::item('line-level', 'Line and level', 'الخط والمنسوب', self::group('Formwork')),
                    self::item('cast-in', 'Cast-in items and embedments', 'العناصر المدفونة', self::group('Formwork')),
                    self::item('ties-bolts', 'Ties and bolts', 'الربطات والمسامير', self::group('Formwork')),
                    self::item('box-outs', 'Box-outs and fixtures', 'الفتحات والتثبيتات', self::group('Formwork')),
                    self::item('release-agent', 'Finish / release agents', 'مواد الفك والتشطيب', self::group('Formwork')),
                    self::item('bracing', 'Bracing / anchoring', 'التدعيم والتثبيت', self::group('Formwork')),
                    self::item('embed-protection', 'Protection', 'الحماية', self::group('Embedments / box-out fixtures')),
                    self::item('embed-tolerances', 'Tolerances / dimensions', 'التفاوتات / الأبعاد', self::group('Embedments / box-out fixtures')),
                    self::item('embed-fixing', 'Fixing / security', 'التثبيت', self::group('Embedments / box-out fixtures')),
                    self::item('embed-tests', 'Tests required', 'الاختبارات المطلوبة', self::group('Embedments / box-out fixtures')),
                ], $okNot),
                self::note('cathodic', 'Cathodic protection is inspected separately.', 'الحماية الكاثودية تفحص بشكل منفصل.'),
                self::resultChoice(),
                self::field('comments', 'Comments', 'ملاحظات', 'longtext'),
            ],
        ], [
            self::signature('Contractor', 'المقاول', 'content'),
            self::signature('Consultant inspector', 'مهندس الاستشاري', 'reply'),
            self::signature('Consultant office manager', 'مدير مكتب الاستشاري', null),
        ]);
    }

    /** @return array<string,mixed> */
    private static function postConcreteInspection(): array
    {
        $okNot = self::okNot();
        $noYes = [self::option('no', 'No', 'لا'), self::option('yes', 'Yes', 'نعم')];
        $okTreat = [self::option('ok', 'OK', 'سليم'), self::option('treatment', 'Treatment', 'معالجة')];
        $noneTreat = [self::option('none', 'None', 'لا يوجد'), self::option('treatment', 'Treatment', 'معالجة')];

        return self::form('post-concrete-inspection', 'CTR', 18, 'Post-Concrete Inspection Report', 'تقرير فحص ما بعد الصب', 'contractor', 'consultant', false, [
            'content' => [
                self::field('nriRef', 'NRI ref.', 'مرجع الطلب', 'text', ['max' => 60]),
                self::workItem(),
                self::field('elements', 'Elements', 'وصف العناصر', 'longtext', ['required' => true]),
                self::field('castDate', 'Pour date', 'تاريخ الصب', 'date'),
                self::field('pourStart', 'Pour start time', 'وقت بداية الصب', 'time'),
                self::field('pourEnd', 'Pour finish time', 'وقت انتهاء الصب', 'time'),
            ],
            'reply' => [
                self::checklist('checks', 'Inspection', 'الفحص', [
                    self::item('dimensions', 'Dimensions', 'الأبعاد', self::group('Dimensional'), $okNot),
                    self::item('curing', 'Curing applied (compound / water)', 'المعالجة (مركب / مياه)', self::group('Curing'), self::yesNo()),
                    self::item('honeycombing', 'Honeycombing', 'التعشيش', self::group('Surface appearance'), $noYes),
                    self::item('voids', 'Other voids', 'فراغات أخرى', self::group('Surface appearance'), $noYes),
                    self::item('formwork-joints', 'Formwork joints', 'فواصل الشدة', self::group('Surface appearance'), $okTreat),
                    self::item('construction-joints', 'Construction joints', 'فواصل الصب', self::group('Surface appearance'), $okTreat),
                    self::item('chamfers', 'Chamfers', 'الشطف', self::group('Surface appearance'), $okTreat),
                    self::item('tie-holes', 'Tie holes', 'فتحات الربط', self::group('Surface appearance'), [self::option('none', 'None', 'لا يوجد'), self::option('filled', 'Filled', 'تم الملء')]),
                    self::item('embedments', 'Embedments', 'العناصر المدفونة', self::group('Surface appearance'), $okNot),
                    self::item('cracks', 'Cracks', 'الشروخ', self::group('Surface appearance'), $noneTreat),
                    self::item('formwork-marks', 'Formwork marks', 'آثار الشدة', self::group('Surface appearance'), $noneTreat),
                    self::item('sand-runs', 'Sand runs', 'انسياب الرمل', self::group('Surface appearance'), $noneTreat),
                ], $okNot),
                self::resultChoice(),
                self::field('comments', 'Notes', 'ملاحظات', 'longtext'),
            ],
        ], [
            self::signature('Contractor', 'المقاول', 'content'),
            self::signature('Consultant', 'الاستشاري', 'reply'),
        ]);
    }

    /** @return array<string,mixed> */
    private static function mepClearance(): array
    {
        $rows = [
            self::item('electrical', 'Electrical', 'كهرباء'), self::item('plumbing', 'Plumbing', 'صحي'),
            self::item('hvac', 'HVAC', 'تكييف'), self::item('other', 'Other', 'أخرى'),
        ];
        $cleared = [self::option('cleared', 'Cleared', 'تم'), self::option('not-cleared', 'Not cleared', 'لم يتم')];

        return self::form('mep-clearance', 'MEP', 19, 'MEP Clearance Prior to Casting Concrete', 'تصريح الأعمال الكهروميكانيكية قبل الصب', 'contractor', 'consultant', false, [
            'content' => [
                self::field('elements', 'Elements / location', 'العناصر / الموقع', 'text', ['required' => true, 'max' => 300]),
                self::field('proposedDate', 'Proposed pour date', 'التاريخ المقترح للصب', 'date', ['required' => true]),
                self::field('proposedTime', 'Time', 'الوقت', 'time'),
                self::checklist('contractorCheck', 'Contractor check', 'مراجعة المقاول', $rows, $cleared),
            ],
            'reply' => [
                self::checklist('consultantCheck', 'Consultant check', 'مراجعة الاستشاري', $rows, $cleared),
                self::choice('mepCleared', 'MEP cleared', 'تم تصريح الأعمال', self::yesNo(), false, true),
                self::field('comments', 'Notes', 'ملاحظات', 'longtext'),
            ],
        ], [
            self::signature('Contractor project manager', 'مدير المشروع للمقاول', 'content'),
            self::signature('Consultant', 'توقيع الاستشاري', 'reply'),
        ], ['consultant', 'owner', 'other']);
    }

    /** @return array<string,mixed> */
    private static function plasteringInspection(): array
    {
        return self::form('plastering-inspection', 'PTR', 23, 'Plastering Work Inspection Report', 'تقرير فحص أعمال البياض', 'contractor', 'consultant', false, [
            'content' => [
                self::field('ref', 'Ref.', 'المرجع', 'text', ['max' => 60]),
                self::field('surface', 'Surface to inspect', 'وصف السطح المطلوب فحصه', 'longtext', ['required' => true]),
                self::field('drawings', 'Approved drawings / revision', 'رقم اللوحات المعتمدة / الإصدار', 'text', ['max' => 200]),
                self::field('floor', 'Floor', 'رقم الطابق', 'text', ['max' => 60]),
                self::field('finishType', 'Finish type', 'نوعية التشطيب', 'text', ['max' => 120]),
                self::field('finishDate', 'Completion date', 'موعد الانتهاء', 'date'),
            ],
            'reply' => [
                self::field('inspectionStart', 'Inspection start', 'بداية الفحص', 'date'),
                self::field('inspectionEnd', 'Inspection end', 'نهاية الفحص', 'date'),
                self::checklist('checks', 'Inspection', 'الفحص', [
                    self::item('dash-mix', 'Mortar mix', 'خلطة المونة', self::group('Dash-bond coat')),
                    self::item('dash-application', 'Application', 'التطبيق', self::group('Dash-bond coat')),
                    self::item('spots-strips', 'Mortar spots and strips', 'البؤج والأوتار', self::group('Verticality and alignment')),
                    self::item('accessories', 'Plastering accessories', 'مستلزمات البياض', self::group('Verticality and alignment')),
                    self::item('sub-frames', 'Sub-frames', 'الحلوق', self::group('Insertions')),
                    self::item('em-embedment', 'E&M embedment', 'التمديدات الكهروميكانيكية', self::group('Insertions')),
                    self::item('plaster-mix', 'Mortar mix', 'خلطة المونة', self::group('Plastering')),
                    self::item('thickness', 'Thickness', 'السمك', self::group('Plastering')),
                    self::item('finish', 'Finish', 'التشطيب', self::group('Plastering')),
                    self::item('watering', 'Watering the surface', 'رش السطح بالمياه', self::group('Curing')),
                ], self::okNot()),
                self::resultChoice(),
                self::field('comments', 'General notes', 'ملاحظات عامة', 'longtext'),
            ],
        ], [
            self::signature('Contractor QC engineer', 'مهندس الجودة المقاول', 'content'),
            self::signature('Consultant QC engineer', 'مهندس الجودة الاستشاري', 'reply'),
        ]);
    }

    /** @return array<string,mixed> */
    private static function finishedWorkInspection(): array
    {
        return self::form('finished-work-inspection', 'TFF', 24, 'Inspection of Finished Work', 'فحص الأعمال المنتهية', 'contractor', 'consultant', false, [
            'content' => [
                self::field('location', 'Location', 'الموقع', 'text', ['required' => true, 'max' => 200]),
                self::field('drawingNo', 'Drawing no.', 'رقم اللوحة', 'text', ['max' => 120]),
                self::field('inspectionRequired', 'Inspection required', 'الفحص المطلوب', 'longtext', ['required' => true]),
                self::field('contractorEngineer', 'Contractor engineer', 'مهندس المقاول', 'text', ['max' => 120]),
                self::field('startDate', 'Start date', 'تاريخ البدء', 'date'),
                self::field('endDate', 'Finish date', 'تاريخ الانتهاء', 'date'),
            ],
            'reply' => [
                self::field('inspectionDate', 'Inspection date', 'تاريخ الفحص', 'date'),
                self::table('items', 'Items', 'البنود', [
                    self::column('item', 'Item', 'البند'),
                    self::column('classification', 'Condition of work', 'تصنيف لحالة العمل', 'text', 200),
                ], 30, 11),
                self::resultChoice(),
                self::field('comments', 'Notes', 'ملاحظات', 'longtext'),
            ],
        ], [
            self::signature('For the contractor', 'عن المقاول', 'content'),
            self::signature('For the consultant', 'عن الاستشاري', 'reply'),
        ]);
    }

    /** @return array<string,mixed> */
    private static function completedActivityInspection(): array
    {
        return self::form('completed-activity-inspection', 'CAI', 25, 'Completed Activity Inspection Report', 'تقرير فحص نشاط مكتمل', 'contractor', 'consultant', false, [
            'content' => [
                self::field('ref', 'Ref.', 'المرجع', 'text', ['max' => 60]),
                self::field('description', 'Works to inspect', 'وصف الأعمال للفحص', 'longtext', ['required' => true]),
                self::field('drawings', 'Approved drawings / revision', 'رقم اللوحات المعتمدة / الإصدار', 'text', ['max' => 200]),
                self::field('location', 'Exact location', 'الموقع بالتحديد', 'text', ['max' => 200]),
                self::choice('status', 'Status', 'الحالة', [
                    self::option('preparing', 'Preparing', 'تجهيز'), self::option('in-progress', 'In progress', 'في العمل'),
                    self::option('done', 'Done', 'تم'),
                ]),
                self::field('workReferredTo', 'Work performed referred to', 'الأعمال المنفذة طبقاً لـ', 'text', ['max' => 200]),
                self::field('documentRef', 'Document ref.', 'مرجع المستند', 'text', ['max' => 120]),
            ],
            'reply' => [
                self::field('inspectionStart', 'Inspection start', 'بداية الفحص', 'date'),
                self::field('inspectionEnd', 'Inspection end', 'نهاية الفحص', 'date'),
                self::table('items', 'Checked items', 'البنود', [
                    self::column('item', 'Item', 'البند'),
                    self::column('result', 'Result', 'النتيجة', 'choice', 0, self::okNot()),
                    self::column('remarks', 'Remarks', 'الملاحظات', 'text', 300),
                ], 30, 6),
                self::resultChoice(),
                self::field('comments', 'General notes', 'ملاحظات عامة', 'longtext'),
            ],
        ], [
            self::signature('Contractor engineer', 'مهندس المقاول', 'content'),
            self::signature('Consultant engineer', 'المهندس الاستشاري', 'reply'),
            self::signature('Contractor project manager', 'مدير المشروع المقاول', null),
            self::signature('Consultant project manager', 'مدير المشروع الاستشاري', null),
        ]);
    }

    // ---- test records ----

    /** @return array<string,mixed> */
    private static function castingReport(): array
    {
        return self::form('casting-report', 'CR', 22, 'Casting Report for In-situ Concrete', 'سجل أعمال الصبات', 'contractor', 'consultant', false, [
            'content' => [
                self::field('elements', 'Elements', 'وصف العناصر', 'longtext', ['required' => true]),
                self::workItem(),
                self::field('nriRef', 'NRI ref.', 'مرجع الطلب', 'text', ['max' => 60]),
                self::field('castDate', 'Date cast', 'تاريخ الصب', 'date', ['required' => true]),
                self::field('timeStart', 'Start time', 'وقت البدء', 'time'),
                self::field('timeFinish', 'Finish time', 'وقت الانتهاء', 'time'),
                self::field('concreteGrade', 'Concrete grade', 'رتبة الخرسانة', 'text', ['max' => 40]),
                self::field('targetSlump', 'Target slump (mm)', 'الهبوط المستهدف (مم)', 'text', ['max' => 40]),
                self::table('trucks', 'Trucks', 'السيارات', [
                    self::column('ticketNo', 'Ticket no.', 'استلام رقم', 'text', 40),
                    self::column('truckNo', 'Truck no.', 'سيارة رقم', 'text', 40),
                    self::column('volume', 'Volume (m³)', 'الكمية (م٣)', 'number', 0, null, 2),
                    self::column('timeBatched', 'Time batched', 'وقت الخلط', 'time'),
                    self::column('arrival', 'Arrival on site', 'وقت الوصول', 'time'),
                    self::column('concTemp', 'Concrete °C', 'حرارة الخرسانة', 'number', 0, null, 1),
                    self::column('airTemp', 'Air °C', 'حرارة الجو', 'number', 0, null, 1),
                    self::column('slump', 'Slump (mm)', 'الهبوط (مم)', 'number', 0, null, 1),
                    self::column('accepted', 'Accepted', 'موافق', 'choice', 0, self::yesNo()),
                    self::column('finish', 'Finish time', 'وقت الانتهاء', 'time'),
                    self::column('cubeSet', 'Cube set ref.', 'مرجع المكعبات', 'text', 40),
                    self::column('cubes', 'No. of cubes', 'عدد المكعبات', 'number'),
                ], 60, 14),
            ],
            'reply' => [
                self::resultChoice(),
                self::field('comments', 'Notes', 'ملاحظات', 'longtext'),
            ],
        ], [
            self::signature('Contractor', 'المقاول', 'content'),
            self::signature('Consultant', 'الاستشاري', 'reply'),
        ]);
    }

    /** @return array<string,mixed> */
    private static function cubeTestReport(): array
    {
        return self::form('cube-test-report', 'CCT', 16, 'Concrete Cube Test Report', 'تقرير اختبار مكعبات الخرسانة', 'contractor', 'consultant', false, [
            'content' => [
                self::field('building', 'Building no.', 'رقم المبنى', 'text', ['max' => 60]),
                self::workItem(),
                self::field('zone', 'Zone', 'تحديد المنطقة', 'text', ['max' => 120]),
                self::field('castDate', 'Date cast', 'تاريخ الصب', 'date', ['required' => true]),
                self::field('supplier', 'Concrete supplier', 'مورد الخرسانة', 'text', ['max' => 160]),
                self::field('testDate', 'Test date', 'تاريخ الاختبار', 'date', ['required' => true]),
                self::field('classType', 'Class and type of concrete', 'رتبة ونوع الخرسانة', 'text', ['max' => 80]),
                self::field('slump', 'Slump (mm)', 'الهبوط (مم)', 'number', ['max' => 1000, 'decimals' => 1]),
                self::field('airContent', 'Air content (%)', 'نسبة الهواء (%)', 'number', ['max' => 100, 'decimals' => 1]),
                self::field('concreteTemp', 'Concrete temp. (°C)', 'حرارة الخرسانة (°م)', 'number', ['max' => 100, 'decimals' => 1]),
                self::field('ambientTemp', 'Ambient temp. (°C)', 'حرارة الجو (°م)', 'number', ['max' => 100, 'decimals' => 1]),
                self::field('unitWeight', 'Unit weight (kg/m³)', 'وحدة الوزن (كجم/م٣)', 'number', ['max' => 10000, 'decimals' => 1]),
                self::choice('age', 'Age of cubes', 'عمر المكعبات', [
                    self::option('7', '7 days', '٧ أيام'), self::option('28', '28 days', '٢٨ يوم'),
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
                ], 30, 3),
            ],
            'reply' => [
                self::resultChoice(),
                self::field('comments', 'Notes', 'ملاحظات', 'longtext'),
            ],
        ], [
            self::signature('Lab technician', 'فني المعمل', 'content'),
            self::signature('Consultant QC engineer', 'م. الجودة الاستشاري', 'reply'),
            self::signature('General supervisor', 'المشرف العام', null),
        ]);
    }

    /** @return array<string,mixed> */
    private static function cubeDeliveryNote(): array
    {
        return self::form('cube-delivery-note', 'TCD', 17, 'Test Cube Delivery Note', 'إذن تسليم مكعبات الاختبار', 'contractor', null, false, [
            'content' => [
                self::field('to', 'To (laboratory)', 'إلى', 'text', ['required' => true, 'max' => 200]),
                self::field('attention', 'Attention', 'عناية', 'text', ['max' => 120]),
                self::field('sendDate', 'Date sent', 'تاريخ الإرسال', 'date', ['required' => true]),
                self::field('sentBy', 'Sent by', 'بواسطة', 'text', ['max' => 120]),
                self::field('code', 'Code', 'الكود', 'text', ['max' => 60]),
                self::table('cubes', 'Details of consignment', 'تفاصيل الشحنة', [
                    self::column('cubeRef', 'Cube ref.', 'مرجع المكعب', 'text', 40),
                    self::column('dateCast', 'Date cast', 'تاريخ الصب', 'date'),
                    self::column('ageAtDespatch', 'Age at despatch', 'العمر عند الإرسال', 'text', 20),
                    self::column('ageAtTest', 'Age at test', 'العمر عند الاختبار', 'text', 20),
                    self::column('testDate', 'Date of test', 'تاريخ الاختبار', 'date'),
                    self::column('remarks', 'Remarks', 'ملاحظات', 'text', 200),
                ], 40, 8, true),
                self::field('notes', 'Notes', 'ملاحظات', 'longtext'),
            ],
        ], [
            self::signature('Sent by', 'المرسل', 'content'),
            self::signature('Received by (laboratory)', 'المستلم (المعمل)', null),
        ]);
    }
}
