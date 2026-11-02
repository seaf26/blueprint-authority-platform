<?php

namespace App\Modules\Site\Repositories\Eloquent;

use App\Modules\Site\Repositories\Contracts\SiteTeamApprovalRepository;
use Illuminate\Support\Facades\DB;

final readonly class EloquentSiteTeamApprovalRepository implements SiteTeamApprovalRepository
{
    public function requestsForContract(string $contractId): array
    {
        $latestReviews = DB::table('site_team_member_reviews')
            ->select('change_request_id', DB::raw('MAX(approval_version) as latest_approval_version'))
            ->groupBy('change_request_id');

        return DB::table('site_team_change_requests as changes')
            ->leftJoinSub($latestReviews, 'latest_reviews', function ($join): void {
                $join->on('latest_reviews.change_request_id', '=', 'changes.id');
            })
            ->leftJoin('site_team_member_reviews as reviews', function ($join): void {
                $join->on('reviews.change_request_id', '=', 'changes.id')
                    ->on('reviews.approval_version', '=', 'latest_reviews.latest_approval_version');
            })
            ->where('changes.contract_id', $contractId)
            ->orderByDesc('changes.created_at')
            ->select([
                'changes.id', 'changes.project_id', 'changes.company_id', 'changes.member_id',
                'changes.team_version', 'changes.name', 'changes.role', 'changes.cv_file_version_id', 'changes.cv_version',
                'changes.change_type', 'changes.replaces_member_id', 'changes.reason', 'changes.state',
                'changes.created_at', 'reviews.id as approval_id', 'reviews.approval_version',
                'reviews.decision', 'reviews.reason as review_reason', 'reviews.reviewed_at',
            ])->get()->all();
    }

    /** @return list<array<string, mixed>> */
    public function currentTeamForContract(string $contractId, string $projectId, string $companyId): array
    {
        $current = [];
        $baseline = DB::table('site_contract_team_rosters')
            ->where('contract_id', $contractId)
            ->where('project_id', $projectId)
            ->where('company_id', $companyId)
            ->orderBy('name')
            ->get(['member_id', 'team_version', 'name', 'role', 'qualification', 'professional_body', 'registration_no', 'years_experience', 'project_experience']);
        foreach ($baseline as $row) {
            $current[$row->member_id] = [
                'member_id' => $row->member_id,
                'team_version' => (int) $row->team_version,
                'name' => $row->name,
                'role' => $row->role,
                'qualification' => $row->qualification,
                'professional_body' => $row->professional_body,
                'registration_no' => $row->registration_no,
                'years_experience' => (int) $row->years_experience,
                'project_experience' => json_decode($row->project_experience, true, 512, JSON_THROW_ON_ERROR),
            ];
        }

        $approved = DB::table('site_team_change_requests')
            ->where('contract_id', $contractId)
            ->where('state', 'approved')
            ->orderBy('created_at')
            ->orderBy('id')
            ->get(['member_id', 'team_version', 'name', 'role', 'change_type', 'replaces_member_id']);
        foreach ($approved as $change) {
            if ($change->change_type === 'replacement' && $change->replaces_member_id !== null) {
                unset($current[$change->replaces_member_id]);
            }
            $current[$change->member_id] = [
                'member_id' => $change->member_id,
                'team_version' => (int) $change->team_version,
                'name' => $change->name,
                'role' => $change->role,
                'qualification' => null,
                'professional_body' => null,
                'registration_no' => null,
                'years_experience' => null,
                'project_experience' => [],
            ];
        }

        $members = array_values($current);
        usort($members, static fn (array $left, array $right): int => [$left['role'], $left['name']] <=> [$right['role'], $right['name']]);

        return $members;
    }

    public function currentTeamMemberForContract(string $contractId, string $projectId, string $companyId, string $memberId): ?array
    {
        foreach ($this->currentTeamForContract($contractId, $projectId, $companyId) as $member) {
            if ($member['member_id'] === $memberId) {
                return $member;
            }
        }

        return null;
    }

    public function hasPendingReplacementForMember(string $contractId, string $memberId): bool
    {
        return DB::table('site_team_change_requests')
            ->where('contract_id', $contractId)
            ->where('change_type', 'replacement')
            ->where('replaces_member_id', $memberId)
            ->where('state', 'pending')
            ->exists();
    }

    public function requestForUpdate(string $changeId): ?object
    {
        return DB::table('site_team_change_requests')->where('id', $changeId)->lockForUpdate()->first();
    }

    public function teamChange(string $changeId): ?object
    {
        return DB::table('site_team_change_requests')->where('id', $changeId)->first();
    }

    public function requestForCommand(string $commandId): ?object
    {
        return DB::table('site_team_change_requests')->where('command_id', $commandId)->first();
    }

    public function reviewForCommand(string $commandId): ?object
    {
        return DB::table('site_team_member_reviews')->where('command_id', $commandId)->first();
    }

    public function currentReview(string $changeId): ?object
    {
        return DB::table('site_team_member_reviews')->where('change_request_id', $changeId)->orderByDesc('approval_version')->first();
    }

    public function currentChangeForMember(string $contractId, string $memberId, int $teamVersion): ?object
    {
        return DB::table('site_team_change_requests')->where('contract_id', $contractId)->where('member_id', $memberId)->where('team_version', $teamVersion)->orderByDesc('created_at')->lockForUpdate()->first();
    }

    /** @return array<string, mixed>|null */
    public function siteTeamCvEvidenceRef(string $fileVersionId, string $projectId, string $contractId, string $companyId, string $memberId, int $teamVersion, int $cvVersion): ?array
    {
        $file = DB::table('controlled_file_versions as file')
            ->join('site_team_member_cv_versions as cv', 'cv.file_version_id', '=', 'file.file_version_id')
            ->where('file.file_version_id', $fileVersionId)
            ->where('file.project_id', $projectId)
            ->where('file.scope_contract_id', $contractId)
            ->where('file.scope_company_id', $companyId)
            ->where('file.owning_record_type', 'site.team-change')
            ->where('file.owning_record_id', $memberId)
            ->where('file.owning_business_version', $teamVersion)
            ->where('file.evidence_kind', 'site-team-cv')
            ->where('cv.contract_id', $contractId)
            ->where('cv.project_id', $projectId)
            ->where('cv.company_id', $companyId)
            ->where('cv.member_id', $memberId)
            ->where('cv.team_version', $teamVersion)
            ->where('cv.cv_version', $cvVersion)
            ->first();
        if ($file === null) {
            return null;
        }

        return [
            'fileVersionId' => $file->file_version_id,
            'fileId' => $file->file_id,
            'objectVersionId' => $file->object_version_id,
            'checksumSha256' => $file->checksum_sha256,
            'scope' => ['projectId' => $file->project_id, 'companyId' => $file->scope_company_id, 'contractId' => $file->scope_contract_id],
            'owningBusinessVersion' => ['recordType' => $file->owning_record_type, 'recordId' => $file->owning_record_id, 'businessVersion' => (int) $file->owning_business_version],
        ];
    }

    public function nextSiteTeamCvVersion(string $contractId, string $memberId): int
    {
        return (int) DB::table('site_team_member_cv_versions')->where('contract_id', $contractId)->where('member_id', $memberId)->max('cv_version') + 1;
    }

    public function siteTeamCvVersionForCommand(string $commandId): ?int
    {
        $version = DB::table('site_team_member_cv_versions')->where('command_id', $commandId)->value('cv_version');

        return $version === null ? null : (int) $version;
    }

    /** @param array<string, mixed> $record */
    public function createSiteTeamCvVersion(array $record): void
    {
        DB::table('site_team_member_cv_versions')->insert($record);
    }

    public function commencementForCommand(string $commandId): ?object
    {
        return DB::table('site_team_member_commencements')->where('command_id', $commandId)->first();
    }

    /** @param array<string, mixed> $record */
    public function createRequest(array $record): void
    {
        DB::table('site_team_change_requests')->insert($record);
    }

    /** @param array<string, mixed> $record */
    public function createReview(array $record): void
    {
        DB::table('site_team_member_reviews')->insert($record);
    }

    public function updateRequestState(string $changeId, string $state, int $recordVersion): bool
    {
        return DB::table('site_team_change_requests')->where('id', $changeId)->where('state', 'pending')
            ->update(['state' => $state, 'record_version' => $recordVersion, 'updated_at' => now()]) === 1;
    }

    /** @param array<string, mixed> $record */
    public function createCommencement(array $record): void
    {
        DB::table('site_team_member_commencements')->insert($record);
    }

    /** @param array<string, mixed> $record */
    public function appendAudit(array $record): void
    {
        DB::table('site_audits')->insert($record);
    }

    /** @param array<string, mixed> $record */
    public function appendOutbox(array $record): void
    {
        DB::table('outbox_messages')->insert($record);
    }
}
