<?php

namespace Tests\Unit\ProjectNotifications;

use App\Modules\ProjectNotifications\Mail\DailyDigestMail;
use App\Modules\ProjectNotifications\Services\DigestWarnings;
use Carbon\CarbonImmutable;
use Tests\TestCase;

/** Spec 352: the early-warning rules and their fixed wording, without the database or the AI. */
final class DigestWarningSignalsTest extends TestCase
{
    private const CONTRACT = '72000000-0000-0000-0000-000000000001';

    public function test_each_rule_finds_only_what_it_should_worst_first(): void
    {
        $now = CarbonImmutable::parse('2026-12-11T08:00:00Z');
        $ncr = fn (string $deadline, string $location, ?array $response = null, string $state = 'open'): array => [
            'contractId' => self::CONTRACT, 'state' => $state, 'deadlineAt' => $deadline, 'latestResponseRef' => $response,
            'location' => $location, 'discipline' => 'Structural', 'severity' => 'major', 'description' => 'SECRET DESCRIPTION',
        ];
        $ncrs = [
            $ncr('2026-12-10T08:00:00Z', 'Level 2, column C4'),
            $ncr('2026-12-07T08:00:00Z', 'Roof slab'),
            $ncr('2026-12-01T08:00:00Z', 'Answered', ['recordId' => 'x']),
            $ncr('2026-12-01T08:00:00Z', 'Closed', null, 'closed'),
            $ncr('2026-12-12T20:00:00Z', 'Stair core'),
            $ncr('2026-12-20T08:00:00Z', 'Far away'),
        ];
        $inspection = fn (string $state, ?string $due, ?array $result, string $location = 'Grid B3'): array => [
            'contractId' => self::CONTRACT, 'state' => $state, 'dueAt' => $due, 'result' => $result, 'location' => $location,
            'activity' => 'Rebar check', 'workItem' => ['code' => 'C-201'],
        ];
        $gradeD = ['grade' => 'D', 'reason' => 'SECRET REASON', 'decidedAt' => '2026-12-05T10:00:00Z'];
        $inspections = [
            $inspection('submitted', '2026-12-11T05:00:00Z', null),
            $inspection('claimed', '2026-12-12T05:00:00Z', null),
            $inspection('submitted', null, null),
            $inspection('graded', '2026-12-01T05:00:00Z', $gradeD, 'Grid A1'),
            $inspection('graded', '2026-12-02T05:00:00Z', [...$gradeD, 'decidedAt' => '2026-12-09T10:00:00Z'], 'grid a1'),
            $inspection('graded', '2026-12-02T05:00:00Z', [...$gradeD, 'decidedAt' => '2026-10-01T10:00:00Z'], 'Grid Z9'),
            $inspection('graded', '2026-12-02T05:00:00Z', $gradeD, 'Grid Z9'),
        ];
        $rfi = fn (string $submitted, ?array $answer = null, string $state = 'submitted'): array => [
            'contractId' => self::CONTRACT, 'subject' => 'Beam depth at B3', 'question' => 'SECRET QUESTION', 'state' => $state,
            'submittedAt' => $submitted, 'answer' => $answer,
        ];
        $rfis = [$rfi('2026-12-01T08:00:00Z'), $rfi('2026-12-06T08:00:00Z'), $rfi('2026-11-01T08:00:00Z', ['text' => 'A'], 'answered')];

        $signals = DigestWarnings::signals($ncrs, $inspections, $rfis, $now);

        self::assertSame(['ncr-late', 'inspection-late', 'grade-d-repeated', 'ncr-due-soon', 'rfi-unanswered'], array_column($signals, 'code'));
        self::assertSame([2, 1, 1, 1, 1], array_column($signals, 'count'));
        self::assertSame('Roof slab', $signals[0]['examples'][0]['location'], 'The most late first.');
        self::assertSame(96, $signals[0]['examples'][0]['hoursLate']);
        self::assertSame(3, $signals[1]['examples'][0]['hoursLate']);
        self::assertSame(2, $signals[2]['examples'][0]['times'], 'Same work item and place, any letter case, last 30 days only.');
        self::assertSame(36, $signals[3]['examples'][0]['hoursLeft']);
        self::assertSame(['subject' => 'Beam depth at B3', 'daysWaiting' => 10], $signals[4]['examples'][0]);
        $text = json_encode($signals, JSON_UNESCAPED_UNICODE);
        self::assertStringNotContainsString('SECRET', $text, 'Descriptions, reasons and questions never leave the record.');
        self::assertStringNotContainsString(self::CONTRACT, json_encode(array_column($signals, 'examples')));

        self::assertSame([], DigestWarnings::signals([], [], [], $now));
    }

    public function test_fixed_wording_is_plain_in_english_and_arabic(): void
    {
        $line = DigestWarnings::fixed(['code' => 'ncr-late', 'count' => 2, 'examples' => [
            ['location' => 'Roof slab', 'hoursLate' => 96], ['location' => 'Level 2, column C4', 'hoursLate' => 5],
        ]]);
        self::assertSame('2 NCRs are past the corrective-action deadline with no contractor response: Roof slab (4 days late); Level 2, column C4 (5 h late).', $line['en']);
        self::assertSame('٢ تقارير عدم مطابقة تجاوزت موعد الإجراء التصحيحي دون رد من المقاول: Roof slab (متأخر ٤ أيام)؛ Level 2, column C4 (متأخر ٥ ساعات).', $line['ar']);

        $line = DigestWarnings::fixed(['code' => 'rfi-unanswered', 'count' => 1, 'examples' => [['subject' => 'Beam depth at B3', 'daysWaiting' => 10]]]);
        self::assertSame('1 RFI has had no answer for more than 7 days: Beam depth at B3 (10 days waiting).', $line['en']);
    }

    public function test_the_email_puts_warnings_first_escaped_and_says_when_ai_wrote_them(): void
    {
        $mail = new DailyDigestMail('Tower A', '2026-12-11', [], ['comments_to_answer' => 0, 'comments_to_close' => 0, 'reviews_waiting' => 0, 'ceo_decisions' => 0],
            'https://example.test/p', [['code' => 'ncr-late', 'en' => 'Two NCRs are <b>late</b>.', 'ar' => 'تقريران متأخران عند Grid A–D / 1–4 (C-04) منذ ٣ أيام.', 'source' => 'assistant']]);
        $html = $mail->content()->htmlString;

        self::assertStringContainsString('Early warnings', $html);
        self::assertStringContainsString('تنبيهات مبكرة', $html);
        self::assertStringContainsString('Two NCRs are &lt;b&gt;late&lt;/b&gt;.', $html);
        self::assertStringContainsString('Worded by AI', $html);
        self::assertStringContainsString('عند <span dir="ltr">Grid A–D / 1–4 (C-04)</span> منذ', $html, 'English place names keep their order inside Arabic.');

        $fixed = new DailyDigestMail('Tower A', '2026-12-11', [], ['comments_to_answer' => 0, 'comments_to_close' => 0, 'reviews_waiting' => 0, 'ceo_decisions' => 0],
            'https://example.test/p', [['code' => 'ncr-late', 'en' => '1 NCR is late.', 'ar' => 'تقرير متأخر.', 'source' => 'fixed']]);
        self::assertStringNotContainsString('Worded by AI', $fixed->content()->htmlString);
        self::assertStringNotContainsString('Early warnings', (new DailyDigestMail('Tower A', '2026-12-11', [], ['comments_to_answer' => 1, 'comments_to_close' => 0, 'reviews_waiting' => 0, 'ceo_decisions' => 0], 'https://example.test/p'))->content()->htmlString);
    }
}
