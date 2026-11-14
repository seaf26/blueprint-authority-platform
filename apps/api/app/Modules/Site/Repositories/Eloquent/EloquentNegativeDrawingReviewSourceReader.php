<?php

namespace App\Modules\Site\Repositories\Eloquent;

use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\Site\Repositories\Contracts\NegativeDrawingReviewSourceReader;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

final readonly class EloquentNegativeDrawingReviewSourceReader implements NegativeDrawingReviewSourceReader
{
    public function __construct(private SiteContractSourceReader $contracts) {}

    public function matchesNegativeDrawingReviewSource(array $source, string $reviewCommandId): bool
    {
        $contract = $this->contracts->contractForSite($source['contract_id']);
        if ($contract === null || $contract->projectId !== $source['project_id']) {
            return false;
        }

        $review = DB::table('site_contractor_drawing_reviews as review')
            ->join('site_contractor_drawings as drawing', 'drawing.id', '=', 'review.drawing_id')
            ->where('review.id', $source['review_record_id'])
            ->where('review.business_version', $source['review_business_version'])
            ->where('review.project_id', $source['project_id'])
            ->where('review.contract_id', $source['contract_id'])
            ->where('review.contract_business_version', $source['contract_business_version'])
            ->where('review.consultant_company_id', $source['company_id'])
            ->where('review.series_id', $source['series_id'])
            ->where('review.series_revision', $source['series_revision'])
            ->where('review.decision', $source['decision'])
            ->where('review.reason', $source['reason'])
            ->where('drawing.id', $source['drawing_record_id'])
            ->where('drawing.project_id', $source['project_id'])
            ->where('drawing.contract_id', $source['contract_id'])
            ->where('drawing.contract_business_version', $source['contract_business_version'])
            ->where('drawing.contractor_company_id', $contract->awardedCompanyId)
            ->where('drawing.series_id', $source['series_id'])
            ->where('drawing.series_revision', $source['series_revision'])
            ->where('drawing.business_version', $source['drawing_business_version'] + 1)
            ->where('drawing.status', $source['decision'])
            ->where('drawing.review_reason', $source['reason'])
            ->first(['review.drawing_id', 'review.submitted_business_version', 'review.reviewer_customer_account_id', 'review.decided_at', 'drawing.reviewed_at']);
        if ($review === null || (int) $review->submitted_business_version !== $source['drawing_business_version']
            || ! $this->sameInstant($review->decided_at, $source['decided_at'])
            || ! $this->sameInstant($review->reviewed_at, $source['decided_at'])) {
            return false;
        }

        $command = DB::table('site_contractor_drawing_commands')
            ->where('command_id', $reviewCommandId)
            ->where('drawing_id', $source['drawing_record_id'])
            ->where('project_id', $source['project_id'])
            ->where('actor_customer_account_id', $review->reviewer_customer_account_id)
            ->where('command_type', 'site.drawing.review')
            ->first(['result', 'created_at']);
        if ($command === null || ! $this->sameInstant($command->created_at, $source['decided_at'])) {
            return false;
        }
        $result = json_decode($command->result, true);
        if (! is_array($result)
            || ($result['result_id'] ?? null) !== $source['drawing_record_id']
            || ($result['decision_ref']['recordType'] ?? null) !== 'site-contractor-drawing-review'
            || ($result['decision_ref']['recordId'] ?? null) !== $source['review_record_id']
            || ($result['decision_ref']['businessVersion'] ?? null) !== $source['review_business_version']
            || ($result['record_ref']['recordType'] ?? null) !== 'shop-drawing'
            || ($result['record_ref']['recordId'] ?? null) !== $source['drawing_record_id']
            || ($result['record_ref']['businessVersion'] ?? null) !== $source['drawing_business_version'] + 1) {
            return false;
        }

        $history = DB::table('site_contractor_drawing_reviews as review')
            ->join('site_contractor_drawings as drawing', 'drawing.id', '=', 'review.drawing_id')
            ->where('review.contract_id', $source['contract_id'])
            ->where('review.contract_business_version', $source['contract_business_version'])
            ->where('review.series_id', $source['series_id'])
            ->where('review.series_revision', '<=', $source['series_revision'])
            ->where('drawing.contractor_company_id', $contract->awardedCompanyId)
            ->whereColumn('review.project_id', 'drawing.project_id')
            ->whereColumn('review.contract_id', 'drawing.contract_id')
            ->whereColumn('review.contract_business_version', 'drawing.contract_business_version')
            ->whereColumn('review.series_id', 'drawing.series_id')
            ->whereColumn('review.series_revision', 'drawing.series_revision')
            ->whereColumn('review.decision', 'drawing.status')
            ->whereColumn('review.reason', 'drawing.review_reason')
            ->orderBy('review.series_revision')
            ->get([
                'review.id as review_id', 'review.project_id', 'review.series_revision', 'review.decision', 'review.business_version',
                'review.submitted_business_version', 'review.reviewer_customer_account_id', 'review.decided_at',
                'drawing.id as drawing_id', 'drawing.parent_review_id', 'drawing.business_version as drawing_business_version',
                'drawing.reviewed_by_customer_account_id', 'drawing.reviewed_at',
            ]);

        if ($history->count() !== $source['series_revision']) {
            return false;
        }

        $previousReviewId = null;
        $negativeReviewCount = 0;
        foreach ($history as $index => $item) {
            if ((int) $item->series_revision !== $index + 1
                || $item->parent_review_id !== $previousReviewId
                || (int) $item->drawing_business_version !== (int) $item->submitted_business_version + 1
                || $item->reviewed_by_customer_account_id !== $item->reviewer_customer_account_id
                || ! $this->sameInstant($item->reviewed_at, Carbon::parse($item->decided_at))
                || ! $this->hasReviewCommandReceipt($item)) {
                return false;
            }

            if (in_array($item->decision, ['rejected', 'revise-and-resubmit'], true)) {
                $negativeReviewCount++;
            }

            $previousReviewId = $item->review_id;
        }

        return $previousReviewId === $source['review_record_id']
            && $negativeReviewCount === $source['rejection_number'];
    }

    private function hasReviewCommandReceipt(object $review): bool
    {
        $commands = DB::table('site_contractor_drawing_commands')
            ->where('drawing_id', $review->drawing_id)
            ->where('project_id', $review->project_id)
            ->where('actor_customer_account_id', $review->reviewer_customer_account_id)
            ->where('command_type', 'site.drawing.review')
            ->get(['result', 'created_at']);

        foreach ($commands as $command) {
            if (! $this->sameInstant($command->created_at, Carbon::parse($review->decided_at))) {
                continue;
            }

            try {
                $result = json_decode($command->result, true, 512, JSON_THROW_ON_ERROR);
            } catch (\JsonException) {
                continue;
            }

            if (is_array($result)
                && ($result['result_id'] ?? null) === $review->drawing_id
                && ($result['record_ref']['recordType'] ?? null) === 'shop-drawing'
                && ($result['record_ref']['recordId'] ?? null) === $review->drawing_id
                && (int) ($result['record_ref']['businessVersion'] ?? 0) === (int) $review->submitted_business_version + 1
                && ($result['decision_ref']['recordType'] ?? null) === 'site-contractor-drawing-review'
                && ($result['decision_ref']['recordId'] ?? null) === $review->review_id
                && (int) ($result['decision_ref']['businessVersion'] ?? 0) === (int) $review->business_version) {
                return true;
            }
        }

        return false;
    }

    private function sameInstant(mixed $value, Carbon $expected): bool
    {
        if ($value instanceof \DateTimeInterface) {
            $actual = Carbon::instance($value);
        } elseif (is_string($value)) {
            $actual = Carbon::parse($value);
        } else {
            return false;
        }

        return $actual->startOfSecond()->equalTo($expected->copy()->startOfSecond());
    }
}
