<?php

namespace Tests\Unit\Tender;

use App\Modules\Tender\Prequalification\QuestionnaireValues;
use PHPUnit\Framework\TestCase;

/** Pre-qualification questions and answers (spec 345). */
final class PrequalificationQuestionnaireValuesTest extends TestCase
{
    public function test_starter_list_is_valid_and_bilingual(): void
    {
        $starter = QuestionnaireValues::starter();
        $this->assertCount(10, $starter);
        $this->assertSame(['q1', 'q2', 'q3'], array_column(array_slice($starter, 0, 3), 'key'));
        foreach ($starter as $question) {
            $this->assertNotSame('', $question['en']);
            $this->assertNotSame('', $question['ar']);
        }
        $this->assertCount(7, $starter[2]['options']);
        $this->assertSame('c1', $starter[3]['columns'][0]['key']);
        $this->assertSame($starter, QuestionnaireValues::normalizeQuestions($starter));
    }

    public function test_questions_keep_keys_and_reject_bad_shapes(): void
    {
        $questions = QuestionnaireValues::normalizeQuestions([
            ['key' => 'q7', 'en' => 'Years', 'ar' => 'سنوات', 'type' => 'number', 'required' => true],
            ['en' => ' New ', 'ar' => 'جديد', 'type' => 'text'],
        ]);
        $this->assertSame(['q7', 'q1'], array_column($questions ?? [], 'key'));
        $this->assertSame('New', $questions[1]['en'] ?? null);
        $this->assertFalse($questions[1]['required'] ?? true);

        $this->assertNull(QuestionnaireValues::normalizeQuestions([['en' => 'A', 'ar' => '', 'type' => 'text']]));
        $this->assertNull(QuestionnaireValues::normalizeQuestions([['en' => 'A', 'ar' => 'ب', 'type' => 'date']]));
        $this->assertNull(QuestionnaireValues::normalizeQuestions([['en' => 'A', 'ar' => 'ب', 'type' => 'choice', 'options' => [['en' => 'x', 'ar' => 'س']]]]));
        $this->assertNull(QuestionnaireValues::normalizeQuestions([['en' => 'A', 'ar' => 'ب', 'type' => 'text', 'score' => 5]]));
        $this->assertNull(QuestionnaireValues::normalizeQuestions([['key' => 'q1', 'en' => 'A', 'ar' => 'ب', 'type' => 'text'], ['key' => 'q1', 'en' => 'B', 'ar' => 'ج', 'type' => 'text']]));
        $this->assertNull(QuestionnaireValues::normalizeQuestions(array_fill(0, 41, ['en' => 'A', 'ar' => 'ب', 'type' => 'text'])));
    }

    public function test_answers_are_checked_against_the_questions(): void
    {
        $questions = QuestionnaireValues::starter();
        $answers = QuestionnaireValues::normalizeAnswers([
            'q1' => 18, 'q2' => ' 12345 ', 'q3' => 'o2', 'q7' => 'yes', 'q8' => '',
            'q4' => [['c1' => 'Tower A', 'c3' => '120000000'], ['c1' => ' ', 'c2' => '']],
        ], $questions);
        $this->assertSame(['q1' => 18, 'q2' => '12345', 'q3' => 'o2', 'q4' => [['c1' => 'Tower A', 'c3' => '120000000']], 'q7' => 'yes'], $answers);
        $this->assertSame(['q5', 'q9', 'q10'], QuestionnaireValues::missingRequired($questions, $answers ?? []));

        $this->assertNull(QuestionnaireValues::normalizeAnswers(['q3' => 'o9'], $questions));
        $this->assertNull(QuestionnaireValues::normalizeAnswers(['q1' => 'many'], $questions));
        $this->assertNull(QuestionnaireValues::normalizeAnswers(['q7' => true], $questions));
        $this->assertNull(QuestionnaireValues::normalizeAnswers(['q99' => 'x'], $questions));
        $this->assertNull(QuestionnaireValues::normalizeAnswers(['q4' => [['c9' => 'x']]], $questions));
        $this->assertSame([], QuestionnaireValues::normalizeAnswers([], $questions));
    }
}
