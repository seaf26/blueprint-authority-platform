<?php

namespace App\Modules\Site\Forms;

/** The builders the site form definitions are written with (see SiteFormCatalogue). */
trait SiteFormBuilders
{
    /**
     * @param  array<string,list<array<string,mixed>>>  $sections
     * @param  list<array<string,mixed>>  $signatures
     * @param  list<string>  $distribution
     * @return array<string,mixed>
     */
    private static function form(string $type, string $code, int $paperNumber, string $en, string $ar, string $opener, ?string $responder, bool $closes, array $sections, array $signatures, array $distribution = []): array
    {
        return [
            'type' => $type, 'code' => $code, 'paperNumber' => $paperNumber, 'title' => ['en' => $en, 'ar' => $ar],
            'opener' => $opener, 'responder' => $responder, 'closes' => $closes,
            'sections' => ['content' => $sections['content'], 'reply' => $sections['reply'] ?? [], 'close' => $sections['close'] ?? []],
            'signatures' => $signatures, 'distribution' => $distribution,
        ];
    }

    /**
     * @param  array<string,mixed>  $extra
     * @return array<string,mixed>
     */
    private static function field(string $key, string $en, string $ar, string $kind = 'text', array $extra = []): array
    {
        $defaults = match ($kind) {
            'text' => ['max' => 300],
            'longtext' => ['max' => 4000],
            'number' => ['min' => 0, 'max' => 1000000, 'decimals' => 0],
            default => [],
        };

        return array_merge(['key' => $key, 'kind' => $kind, 'label' => ['en' => $en, 'ar' => $ar], 'required' => false], $defaults, $extra);
    }

    /**
     * @param  list<array<string,mixed>>  $options
     * @return array<string,mixed>
     */
    private static function choice(string $key, string $en, string $ar, array $options, bool $multiple = false, bool $required = false): array
    {
        return self::field($key, $en, $ar, 'choice', ['options' => $options, 'multiple' => $multiple, 'required' => $required]);
    }

    /**
     * @param  list<array<string,mixed>>  $cells
     * @return array<string,mixed>
     */
    private static function counts(string $key, string $en, string $ar, array $cells): array
    {
        return self::field($key, $en, $ar, 'counts', ['cells' => $cells]);
    }

    /**
     * @param  list<array<string,mixed>>  $columns
     * @return array<string,mixed>
     */
    private static function table(string $key, string $en, string $ar, array $columns, int $maxRows, int $printRows, bool $required = false): array
    {
        return self::field($key, $en, $ar, 'table', ['columns' => $columns, 'maxRows' => $maxRows, 'printRows' => $printRows, 'required' => $required]);
    }

    /**
     * @param  list<array<string,mixed>>  $items
     * @param  list<array<string,mixed>>  $results
     * @return array<string,mixed>
     */
    private static function checklist(string $key, string $en, string $ar, array $items, array $results): array
    {
        return self::field($key, $en, $ar, 'checklist', ['items' => $items, 'results' => $results]);
    }

    /** @return array<string,mixed> */
    private static function note(string $key, string $en, string $ar): array
    {
        return self::field($key, $en, $ar, 'note');
    }

    /**
     * @param  list<array<string,mixed>>|null  $options
     * @return array<string,mixed>
     */
    private static function column(string $key, string $en, string $ar, string $kind = 'text', int $max = 300, ?array $options = null, int $decimals = 0): array
    {
        $column = ['key' => $key, 'kind' => $kind, 'label' => ['en' => $en, 'ar' => $ar]];
        if ($kind === 'text') {
            $column['max'] = $max > 0 ? $max : 300;
        }
        if ($kind === 'number') {
            $column += ['min' => 0, 'max' => 1000000, 'decimals' => $decimals];
        }
        if ($kind === 'choice') {
            $column['options'] = $options ?? [];
        }

        return $column;
    }

    /** @return array<string,mixed> */
    private static function computed(string $key, string $en, string $ar): array
    {
        return ['key' => $key, 'kind' => 'computed', 'label' => ['en' => $en, 'ar' => $ar]];
    }

    /** @return array<string,mixed> */
    private static function cell(string $key, string $en, string $ar): array
    {
        return ['key' => $key, 'label' => ['en' => $en, 'ar' => $ar]];
    }

    /**
     * @param  array{en:string,ar:string}|null  $group
     * @param  list<array<string,mixed>>|null  $results
     * @return array<string,mixed>
     */
    private static function item(string $key, string $en, string $ar, ?array $group = null, ?array $results = null): array
    {
        return ['key' => $key, 'label' => ['en' => $en, 'ar' => $ar], 'group' => $group, 'results' => $results];
    }

    /** @return array{en:string,ar:string} */
    private static function group(string $en): array
    {
        $ar = [
            'Setting out / survey' => 'التوقيع المساحي', 'Reinforcement' => 'حديد التسليح', 'Formwork' => 'الشدات',
            'Embedments / box-out fixtures' => 'العناصر المدفونة والفتحات', 'Dimensional' => 'الأبعاد', 'Curing' => 'المعالجة',
            'Surface appearance' => 'مظهر السطح', 'Dash-bond coat' => 'طبقة الطرطشة', 'Verticality and alignment' => 'الرأسية والاستقامة',
            'Insertions' => 'التركيبات', 'Plastering' => 'البياض',
        ][$en];

        return ['en' => $en, 'ar' => $ar];
    }

    /** @return array<string,mixed> */
    private static function option(string $value, string $en, string $ar): array
    {
        return ['value' => $value, 'label' => ['en' => $en, 'ar' => $ar]];
    }

    /** @return array<string,mixed> */
    private static function signature(string $en, string $ar, ?string $step): array
    {
        return ['label' => ['en' => $en, 'ar' => $ar], 'step' => $step];
    }

    /** @return array<string,mixed> */
    private static function decision4(): array
    {
        return self::choice('decision', 'Consultant decision', 'قرار الاستشاري', [
            self::option('approved', 'Approved', 'موافقة'),
            self::option('approved-with-comments', 'Approved with comments', 'موافق مع ملاحظات'),
            self::option('revise-resubmit', 'Revise and resubmit', 'إعادة تقديم'),
            self::option('rejected', 'Rejected', 'مرفوض'),
        ], false, true);
    }

    /** @return array<string,mixed> */
    private static function resultChoice(): array
    {
        return self::choice('result', 'Inspection result', 'نتيجة الفحص', [
            self::option('accepted', 'Accepted', 'مقبول'),
            self::option('accepted-with-comments', 'Accepted with comments', 'مقبول مع ملاحظات'),
            self::option('rejected', 'Rejected — re-inspect', 'مرفوض — يعاد الفحص'),
        ], false, true);
    }

    /** @return list<array<string,mixed>> */
    private static function disciplines4(): array
    {
        return [
            self::option('mechanical', 'Mechanical', 'ميكانيكا'), self::option('architectural', 'Architectural', 'عمارة'),
            self::option('civil', 'Civil', 'مدني'), self::option('electrical', 'Electrical', 'كهرباء'),
        ];
    }

    /** @return list<array<string,mixed>> */
    private static function yesNo(): array
    {
        return [self::option('yes', 'Yes', 'نعم'), self::option('no', 'No', 'لا')];
    }

    /** @return list<array<string,mixed>> */
    private static function okNot(): array
    {
        return [self::option('ok', 'OK', 'مطابق'), self::option('not-ok', 'Not OK', 'غير مطابق')];
    }

    /** @return list<array<string,mixed>> */
    private static function acceptedNot(): array
    {
        return [self::option('accepted', 'Accepted', 'مقبول'), self::option('not-accepted', 'Not accepted', 'غير مقبول')];
    }

    /**
     * A line of the contract's bill of quantities (owner request 2026-12-09): stored as {id, code} and checked against
     * the contract when saved, so registers, the inspection and test plan and the concrete tracker can follow it.
     *
     * @return array<string,mixed>
     */
    private static function workItem(bool $required = false): array
    {
        return self::field('workItem', 'BOQ item', 'بند المقايسة', 'workItem', ['required' => $required]);
    }

    /** @return list<array<string,mixed>> */
    private static function acceptRejectHold(): array
    {
        return [self::option('accept', 'Accept', 'قبول'), self::option('reject', 'Reject', 'رفض'), self::option('hold', 'Hold', 'تعليق')];
    }
}
