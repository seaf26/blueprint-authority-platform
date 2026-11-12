<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Repositories\Contracts\SiteDailyReportRepository;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;

/** Appends an immutable corrected version; it never rewrites an issued Site daily report. */
final readonly class ReviseDailyProgressReport
{
    /** @var list<string> */
    private const REVISE_ROLES = ['contractor-site-engineer'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private FileVersionRepository $fileVersions,
        private SiteDailyReportRepository $reports,
    ) {}

    /**
     * @param  array{command_id:string,report_id:string,replacement_id:string,contract_id:string,report_date:string,weather:string,labour_count:int|null,equipment:list<string>,completed_activities:list<string>,ongoing_activities:list<string>,issues:list<string>,delays:list<string>,photo_file_version_ids:list<string>,correction_reason:string}  $input
     * @return array{status:string,result?:array<string,mixed>}
     */
    public function execute(User $user, array $input): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return ['status' => 'denied'];
        }

        return DB::transaction(function () use ($user, $account, $input): array {
            $currentAccount = $this->authority->customerAccountFor($user);
            if ($currentAccount === null || $currentAccount->id !== $account->id || $currentAccount->company_id !== $account->company_id) {
                return ['status' => 'denied'];
            }
            $account = $currentAccount;
            $contract = $this->contracts->contractForSiteForUpdate($input['contract_id']);
            if (! $this->siteIsAvailable($contract) || $contract->awardedCompanyId !== $account->company_id
                || $this->contracts->completedCurrentHandoverForSite($input['contract_id'], $contract->businessVersion) === null) {
                return ['status' => 'inaccessible'];
            }
            if (! $this->authorized($account->id, $contract)) {
                return ['status' => 'denied'];
            }
            $source = $this->reports->reportForUpdate($input['report_id']);
            if ($source === null || $source->state !== 'issued' || $source->contract_id !== $contract->id || $source->project_id !== $contract->projectId
                || (int) $source->contract_business_version !== $contract->businessVersion) {
                return ['status' => 'source-changed'];
            }
            $rootId = $source->root_report_id ?? $source->id;
            $latest = $this->reports->latestVersionForUpdate($rootId);
            $replacement = $this->reports->reportForUpdate($input['replacement_id']);
            $fingerprint = $this->fingerprint($account->id, $input);
            $prior = $this->reports->commandForUpdate($input['command_id']);
            if ($prior !== null) {
                if ($prior->actor_customer_account_id !== $account->id || $prior->daily_report_id !== $input['replacement_id']
                    || ! hash_equals($prior->command_fingerprint, $fingerprint)) {
                    return ['status' => 'retry-conflict'];
                }
                $result = $this->historicalResult($prior->result);
                $priorVersion = (int) ($result['record_ref']['businessVersion'] ?? 0);
                $expectedContent = [
                    'weather' => $input['weather'], 'labourCount' => $input['labour_count'], 'equipment' => $input['equipment'],
                    'completedActivities' => $input['completed_activities'], 'ongoingActivities' => $input['ongoing_activities'],
                    'issues' => $input['issues'], 'delays' => $input['delays'], 'photoFileVersionIds' => $input['photo_file_version_ids'],
                ];
                if ($replacement === null || $latest?->id !== $replacement->id || $replacement->corrects_report_id !== $source->id
                    || $replacement->state !== 'issued' || $replacement->contract_id !== $contract->id || $replacement->project_id !== $contract->projectId
                    || $replacement->author_customer_account_id !== $account->id || $replacement->author_company_id !== $account->company_id
                    || $replacement->report_date !== $input['report_date'] || $replacement->correction_reason !== $input['correction_reason']
                    || ! $this->contentMatches($replacement->content, $expectedContent)
                    || (int) $replacement->business_version !== $priorVersion || $priorVersion !== (int) $source->business_version + 1
                    || ! $this->photosAreExact($input['photo_file_version_ids'], $contract, $account->id, $account->company_id, $input['replacement_id'], $priorVersion)
                    || ($result['record_ref']['recordId'] ?? null) !== $replacement->id || ($result['state'] ?? null) !== 'issued') {
                    return ['status' => 'source-changed'];
                }

                return ['status' => 'replayed', 'result' => $result];
            }
            if ($latest === null || $latest->id !== $source->id || $replacement !== null) {
                return ['status' => 'source-changed'];
            }
            $businessVersion = ((int) $latest->business_version) + 1;
            if (! $this->photosAreExact($input['photo_file_version_ids'], $contract, $account->id, $account->company_id, $input['replacement_id'], $businessVersion)) {
                return ['status' => 'source-changed'];
            }
            $at = now();
            $rootId = $source->root_report_id ?? $source->id;
            $content = [
                'weather' => $input['weather'], 'labourCount' => $input['labour_count'], 'equipment' => $input['equipment'],
                'completedActivities' => $input['completed_activities'], 'ongoingActivities' => $input['ongoing_activities'],
                'issues' => $input['issues'], 'delays' => $input['delays'], 'photoFileVersionIds' => $input['photo_file_version_ids'],
            ];
            $this->reports->createReport([
                'id' => $input['replacement_id'], 'root_report_id' => $rootId, 'corrects_report_id' => $source->id,
                'project_id' => $contract->projectId, 'contract_id' => $contract->id, 'contract_business_version' => $contract->businessVersion,
                'author_customer_account_id' => $account->id, 'author_company_id' => $account->company_id, 'report_date' => $input['report_date'],
                'content' => json_encode($content, JSON_THROW_ON_ERROR), 'state' => 'issued', 'correction_reason' => $input['correction_reason'],
                'submitted_at' => $at, 'business_version' => $businessVersion, 'record_version' => 1, 'created_at' => $at, 'updated_at' => $at,
            ]);
            $result = ['outcome' => 'committed', 'state' => 'issued', 'record_ref' => $this->ref($input['replacement_id'], $businessVersion), 'submittedAt' => $at->toISOString()];
            $eventId = (string) Str::uuid();
            $this->reports->createCommand(['command_id' => $input['command_id'], 'daily_report_id' => $input['replacement_id'], 'actor_customer_account_id' => $account->id, 'command_fingerprint' => $fingerprint, 'result' => json_encode($result, JSON_THROW_ON_ERROR), 'created_at' => $at]);
            $this->reports->appendAudit(['id' => (string) Str::uuid(), 'action' => 'site.daily-report.revise', 'actor_customer_account_id' => $account->id, 'company_id' => $account->company_id, 'project_id' => $contract->projectId, 'record_id' => $input['replacement_id'], 'metadata' => json_encode(['correctsReportId' => $source->id, 'businessVersion' => $businessVersion], JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at]);
            $this->reports->appendOutboxMessage($this->outbox($eventId, $contract, $account->id, $account->company_id, $input['command_id'], $input['replacement_id'], $businessVersion, $at));

            return ['status' => 'revised', 'result' => $result];
        }, 3);
    }

    private function siteIsAvailable(?SiteContractSnapshot $contract): bool
    {
        return $contract !== null && $contract->state === 'Active' && $contract->siteActivation === 'Available';
    }

    private function authorized(string $accountId, SiteContractSnapshot $contract): bool
    {
        return $this->access->allows(new ScopedAccessRequest($accountId, 'site.daily-report.revise', ScopedGrantScope::contract($contract->projectId, $contract->id), AppointmentRequirement::None, now(), self::REVISE_ROLES, phase: 'Execution', recordState: 'issued'));
    }

    /** @param list<string> $ids */
    private function photosAreExact(array $ids, SiteContractSnapshot $contract, string $accountId, string $companyId, string $reportId, int $businessVersion): bool
    {
        if (count($ids) !== count(array_unique($ids))) {
            return false;
        }
        foreach ($ids as $id) {
            $version = $this->fileVersions->findOriginalVersionForOwner($id, $contract->projectId, $companyId, 'daily-report-photo', $reportId, $businessVersion, $contract->id);
            $scope = $version?->evidenceRef['scope'] ?? null;
            $owner = $version?->evidenceRef['owningBusinessVersion'] ?? null;
            if ($version === null || ! str_starts_with($version->mediaType, 'image/') || $version->uploaderActorId !== $accountId || ! is_array($scope) || ! is_array($owner)
                || ($scope['projectId'] ?? null) !== $contract->projectId || ($scope['companyId'] ?? null) !== $companyId || ($scope['contractId'] ?? null) !== $contract->id
                || ($owner['recordType'] ?? null) !== 'daily-report-photo' || ($owner['recordId'] ?? null) !== $reportId || (int) ($owner['businessVersion'] ?? 0) !== $businessVersion) {
                return false;
            }
        }

        return true;
    }

    /** @param array<string,mixed> $input */
    private function fingerprint(string $actorId, array $input): string
    {
        return hash('sha256', json_encode(['actorId' => $actorId, 'commandType' => 'site.daily-report.revise', 'command' => $input], JSON_THROW_ON_ERROR));
    }

    /** @return array<string,mixed> */
    private function historicalResult(string $result): array
    {
        $decoded = json_decode($result, true, 512, JSON_THROW_ON_ERROR);
        if (! is_array($decoded)) {
            throw new RuntimeException('Invalid persisted Site daily-report result.');
        }
        $decoded['outcome'] = 'historical-result';

        return $decoded;
    }

    /** @param array<string,mixed> $expected */
    private function contentMatches(string $stored, array $expected): bool
    {
        $decoded = json_decode($stored, true, 512, JSON_THROW_ON_ERROR);

        return is_array($decoded) && $this->sortKeys($decoded) === $this->sortKeys($expected);
    }

    /** @param array<mixed> $value
     * @return array<mixed>
     */
    private function sortKeys(array $value): array
    {
        foreach ($value as &$child) {
            if (is_array($child)) {
                $child = $this->sortKeys($child);
            }
        }
        unset($child);
        if (! array_is_list($value)) {
            ksort($value);
        }

        return $value;
    }

    /** @return array<string,mixed> */
    private function outbox(string $eventId, SiteContractSnapshot $contract, string $accountId, string $companyId, string $commandId, string $reportId, int $businessVersion, Carbon $at): array
    {
        $ref = $this->ref($reportId, $businessVersion);
        $event = ['eventId' => $eventId, 'eventType' => 'workflow.transition.committed', 'schemaVersion' => 2, 'producer' => ['name' => 'site', 'version' => '0.1.0'], 'source' => $ref, 'scope' => ['projectId' => $contract->projectId, 'contractId' => $contract->id], 'occurredAt' => $at->toISOString(), 'recordedAt' => $at->toISOString(), 'attribution' => ['actorId' => $accountId, 'organisationId' => $companyId, 'roleReference' => 'contractor-site-engineer'], 'correlationId' => (string) Str::uuid(), 'causationId' => $commandId, 'payload' => ['kind' => 'workflow-transition', 'transition' => 'site.daily-report.revise', 'result' => $ref, 'evidenceRefs' => []]];

        return ['id' => (string) Str::uuid(), 'event_id' => $eventId, 'event_type' => 'workflow.transition.committed', 'schema_version' => 2, 'aggregate_type' => 'site.daily-report', 'aggregate_id' => $reportId, 'scope_company_id' => $companyId, 'scope_project_id' => $contract->projectId, 'payload' => json_encode($event, JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at, 'updated_at' => $at];
    }

    /** @return array{recordType:string,recordId:string,businessVersion:int} */
    private function ref(string $id, int $version): array
    {
        return ['recordType' => 'daily-report', 'recordId' => $id, 'businessVersion' => $version];
    }
}
