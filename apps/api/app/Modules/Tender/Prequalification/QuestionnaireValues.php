<?php

namespace App\Modules\Tender\Prequalification;

/**
 * Pre-qualification questions and answers (spec 345): what a question may hold, what an answer may hold, and which
 * required questions are still unanswered. Answers are information for the evaluator, who still decides Pass or Fail
 * by hand; nothing here scores or blocks.
 */
final class QuestionnaireValues
{
    public const TYPES = ['text', 'number', 'yes-no', 'choice', 'table'];

    public const MAX_QUESTIONS = 40;

    private const QUESTION_KEYS = ['ar', 'columns', 'en', 'hintAr', 'hintEn', 'key', 'options', 'required', 'type'];

    /**
     * The starter list the owner can begin from (Egyptian practice: Federation grade, similar works, key staff,
     * equipment, quality and safety record, workload). Written for this product; edit freely.
     *
     * @return list<array<string,mixed>>
     */
    public static function starter(): array
    {
        $grades = [];
        foreach (['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh'] as $index => $grade) {
            $grades[] = ['en' => $grade.' grade', 'ar' => ['الأولى', 'الثانية', 'الثالثة', 'الرابعة', 'الخامسة', 'السادسة', 'السابعة'][$index]];
        }
        $questions = [
            ['en' => 'Years in contracting business', 'ar' => 'عدد سنوات العمل في المقاولات', 'type' => 'number', 'required' => true],
            ['en' => 'Commercial register number', 'ar' => 'رقم السجل التجاري', 'type' => 'text', 'required' => true],
            ['en' => 'Egyptian Federation for Construction and Building Contractors grade', 'ar' => 'فئة التصنيف بالاتحاد المصري لمقاولي التشييد والبناء', 'type' => 'choice', 'required' => true, 'options' => $grades,
                'hintEn' => 'Attach the classification certificate as evidence.', 'hintAr' => 'أرفق شهادة التصنيف ضمن المستندات.'],
            ['en' => 'Similar projects in the last 5 years', 'ar' => 'مشروعات مماثلة خلال آخر ٥ سنوات', 'type' => 'table', 'required' => true, 'columns' => [
                ['en' => 'Project', 'ar' => 'المشروع'], ['en' => 'Client', 'ar' => 'المالك'], ['en' => 'Value (EGP)', 'ar' => 'القيمة (جنيه)'],
                ['en' => 'Completion year', 'ar' => 'سنة الانتهاء'], ['en' => 'Role (main / sub)', 'ar' => 'الدور (رئيسي / باطن)'],
            ]],
            ['en' => 'Key staff proposed for this project', 'ar' => 'الجهاز الفني المقترح للمشروع', 'type' => 'table', 'required' => true, 'columns' => [
                ['en' => 'Name', 'ar' => 'الاسم'], ['en' => 'Position', 'ar' => 'الوظيفة'], ['en' => 'Years of experience', 'ar' => 'سنوات الخبرة'],
            ]],
            ['en' => 'Main equipment available', 'ar' => 'المعدات الرئيسية المتاحة', 'type' => 'table', 'required' => false, 'columns' => [
                ['en' => 'Equipment', 'ar' => 'المعدة'], ['en' => 'Number', 'ar' => 'العدد'], ['en' => 'Owned or hired', 'ar' => 'ملك أو إيجار'],
            ]],
            ['en' => 'Certified to ISO 9001 (quality)', 'ar' => 'حاصل على شهادة الأيزو ٩٠٠١ (الجودة)', 'type' => 'yes-no', 'required' => false],
            ['en' => 'Lost-time injuries in the last 3 years', 'ar' => 'عدد الإصابات المسببة لتوقف العمل خلال آخر ٣ سنوات', 'type' => 'number', 'required' => false],
            ['en' => 'Annual turnover last financial year (EGP)', 'ar' => 'حجم الأعمال السنوي لآخر سنة مالية (جنيه)', 'type' => 'number', 'required' => true],
            ['en' => 'Value of work in hand not yet executed (EGP)', 'ar' => 'قيمة الأعمال الجارية غير المنفذة (جنيه)', 'type' => 'number', 'required' => true],
        ];

        return self::normalizeQuestions($questions) ?? [];
    }

    /**
     * Checks and tidies the owner's question list; keeps each question's key so earlier answers stay matched.
     *
     * @return list<array<string,mixed>>|null null when anything is not allowed
     */
    public static function normalizeQuestions(mixed $input): ?array
    {
        if (! is_array($input) || ! array_is_list($input) || count($input) > self::MAX_QUESTIONS) {
            return null;
        }
        $used = [];
        foreach ($input as $question) {
            if (is_array($question) && is_string($question['key'] ?? null) && preg_match('/^q[0-9]{1,3}$/', $question['key']) === 1) {
                $used[] = $question['key'];
            }
        }
        if (count($used) !== count(array_unique($used))) {
            return null;
        }
        $next = 1;
        $questions = [];
        foreach ($input as $question) {
            if (! is_array($question) || array_diff(array_keys($question), self::QUESTION_KEYS) !== []) {
                return null;
            }
            $en = self::text($question['en'] ?? null, 300);
            $ar = self::text($question['ar'] ?? null, 300);
            $type = $question['type'] ?? null;
            if ($en === null || $ar === null || ! in_array($type, self::TYPES, true) || ! is_bool($question['required'] ?? false)) {
                return null;
            }
            $key = $question['key'] ?? null;
            if (! is_string($key) || ! in_array($key, $used, true)) {
                while (in_array('q'.$next, $used, true)) {
                    $next++;
                }
                $key = 'q'.$next;
                $used[] = $key;
            }
            $one = ['key' => $key, 'en' => $en, 'ar' => $ar, 'type' => $type, 'required' => (bool) ($question['required'] ?? false)];
            foreach (['hintEn', 'hintAr'] as $hint) {
                if (($question[$hint] ?? null) !== null && ($question[$hint] ?? '') !== '') {
                    $value = self::text($question[$hint], 300);
                    if ($value === null) {
                        return null;
                    }
                    $one[$hint] = $value;
                }
            }
            if ($type === 'choice') {
                $one['options'] = self::labels($question['options'] ?? null, 'o', 2, 12);
                if ($one['options'] === null) {
                    return null;
                }
            } elseif (array_key_exists('options', $question) && $question['options'] !== null) {
                return null;
            }
            if ($type === 'table') {
                $one['columns'] = self::labels($question['columns'] ?? null, 'c', 1, 8);
                if ($one['columns'] === null) {
                    return null;
                }
            } elseif (array_key_exists('columns', $question) && $question['columns'] !== null) {
                return null;
            }
            $questions[] = $one;
        }

        return $questions;
    }

    /**
     * Checks a contractor's answers against the questions; empty answers are left out.
     *
     * @param  list<array<string,mixed>>  $questions
     * @return array<string,mixed>|null null when anything is not allowed
     */
    public static function normalizeAnswers(mixed $input, array $questions): ?array
    {
        if (! is_array($input) || ($input !== [] && array_is_list($input))) {
            return null;
        }
        $byKey = [];
        foreach ($questions as $question) {
            $byKey[$question['key']] = $question;
        }
        $answers = [];
        foreach ($input as $key => $value) {
            $question = $byKey[$key] ?? null;
            if ($question === null) {
                return null;
            }
            if ($value === null || $value === '' || $value === []) {
                continue;
            }
            $clean = self::answer($question, $value);
            if ($clean === null) {
                return null;
            }
            if ($clean !== []) {
                $answers[$key] = $clean;
            }
        }
        ksort($answers);

        return $answers;
    }

    /**
     * @param  list<array<string,mixed>>  $questions
     * @param  array<string,mixed>  $answers
     * @return list<string> keys of required questions with no answer
     */
    public static function missingRequired(array $questions, array $answers): array
    {
        $missing = [];
        foreach ($questions as $question) {
            if ($question['required'] && ! array_key_exists($question['key'], $answers)) {
                $missing[] = $question['key'];
            }
        }

        return $missing;
    }

    /** @param  array<string,mixed>  $question */
    private static function answer(array $question, mixed $value): mixed
    {
        return match ($question['type']) {
            'text' => self::text($value, 2000),
            'number' => (is_int($value) || is_float($value)) && is_finite((float) $value) && abs((float) $value) <= 1e13 ? $value : null,
            'yes-no' => in_array($value, ['yes', 'no'], true) ? $value : null,
            'choice' => is_string($value) && in_array($value, array_column($question['options'], 'key'), true) ? $value : null,
            'table' => self::rows($value, array_column($question['columns'], 'key')),
            default => null,
        };
    }

    /**
     * @param  list<string>  $columns
     * @return list<array<string,string>>|null
     */
    private static function rows(mixed $value, array $columns): ?array
    {
        if (! is_array($value) || ! array_is_list($value) || count($value) > 30) {
            return null;
        }
        $rows = [];
        foreach ($value as $row) {
            if (! is_array($row) || array_diff(array_keys($row), $columns) !== []) {
                return null;
            }
            $clean = [];
            foreach ($columns as $column) {
                $cell = $row[$column] ?? '';
                if (! is_string($cell) || mb_strlen($cell) > 300) {
                    return null;
                }
                $cell = trim($cell);
                if ($cell !== '') {
                    $clean[$column] = $cell;
                }
            }
            if ($clean !== []) {
                $rows[] = $clean;
            }
        }

        return $rows;
    }

    /** @return list<array{key:string,en:string,ar:string}>|null */
    private static function labels(mixed $value, string $prefix, int $min, int $max): ?array
    {
        if (! is_array($value) || ! array_is_list($value) || count($value) < $min || count($value) > $max) {
            return null;
        }
        $labels = [];
        foreach ($value as $index => $label) {
            if (! is_array($label) || array_diff(array_keys($label), ['ar', 'en', 'key']) !== []) {
                return null;
            }
            $en = self::text($label['en'] ?? null, 120);
            $ar = self::text($label['ar'] ?? null, 120);
            if ($en === null || $ar === null) {
                return null;
            }
            $labels[] = ['key' => $prefix.($index + 1), 'en' => $en, 'ar' => $ar];
        }

        return $labels;
    }

    private static function text(mixed $value, int $max): ?string
    {
        if (! is_string($value)) {
            return null;
        }
        $value = trim($value);

        return $value === '' || mb_strlen($value) > $max ? null : $value;
    }
}
