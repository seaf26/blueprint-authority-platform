<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\ControlledEvidence\Services\FileVersionMetadata;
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

/** Creates a Site-owned draft first and issues it only with complete, current Contract facts. */
final readonly class SubmitDailyProgressReport
{
    /** @var list<string> */
    private const SUBMIT_ROLES = ['contractor-site-engineer'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private FileVersionRepository $fileVersions,
        private SiteDailyReportRepository $reports,
    ) {}

    /**
     * @param  array{command_id:string,report_id:string,contract_id:string,report_date:string,weather:string,labour_count:int|null,equipment:list<string>,completed_activities:list<string>,ongoing_activities:list<string>,issues:list<string>,delays:list<string>,photo_file_version_ids:list<string>,issue:bool}  $input
     * @return array{status:string,result?:array<string,mixed>,missing?:list<string>}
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

            $at = now();
            $report = $this->reports->reportForUpdate($input['report_id']);
            if ($report !== null && (! in_array($report->state, ['draft', 'issued'], true) || $report->contract_id !== $contract->id
                || $report->project_id !== $contract->projectId || (int) $report->contract_business_version !== $contract->businessVersion
                || $report->author_customer_account_id !== $account->id || $report->author_company_id !== $account->company_id)) {
                return ['status' => 'source-changed'];
            }
            if (! $this->photosAreExact($input['photo_file_version_ids'], $contract, $account->id, $account->company_id, $input['report_id'])) {
                return ['status' => 'source-changed'];
            }

            $fingerprint = $this->fingerprint($account->id, $input);
            $prior = $this->reports->commandForUpdate($input['command_id']);
            if ($prior !== null) {
                if ($prior->actor_customer_account_id !== $account->id || $prior->daily_report_id !== $input['report_id']
                    || ! hash_equals($prior->command_fingerprint, $fingerprint)) {
                    return ['status' => 'retry-conflict'];
                }
                $result = $this->historicalResult($prior->result);
                if ($report === null || $report->state !== 'issued' || ! $input['issue'] || $report->report_date !== $input['report_date']
                    || ! $this->contentMatches($report->content, $this->content($input)) || (int) $report->business_version !== 1
                    || ($result['record_ref']['recordId'] ?? null) !== $report->id || ($result['state'] ?? null) !== 'issued') {
                    return ['status' => 'source-changed'];
                }

                return ['status' => 'replayed', 'result' => $result];
            }
            if ($report !== null && $report->state !== 'draft') {
                return ['status' => 'source-changed'];
            }

            $content = $this->content($input);
            if ($report === null) {
                $this->reports->createReport([
                    'id' => $input['report_id'], 'root_report_id' => null, 'corrects_report_id' => null,
                    'project_id' => $contract->projectId, 'contract_id' => $contract->id, 'contract_business_version' => $contract->businessVersion,
                    'author_customer_account_id' => $account->id, 'author_company_id' => $account->company_id, 'report_date' => $input['report_date'],
                    'content' => json_encode($content, JSON_THROW_ON_ERROR), 'state' => 'draft', 'correction_reason' => null,
                    'submitted_at' => null, 'business_version' => 1, 'record_version' => 1, 'created_at' => $at, 'updated_at' => $at,
                ]);
                $report = $this->reports->reportForUpdate($input['report_id']);
                if ($report === null) {
                    throw new RuntimeException('The daily report draft was not persisted.');
                }
            } elseif (! $this->reports->updateDraft($report, ['report_date' => $input['report_date'], 'content' => json_encode($content, JSON_THROW_ON_ERROR)], $at)) {
                throw new RuntimeException('The daily report draft changed while being saved.');
            }

            $missing = $this->missing($input);
            if ($input['issue'] && $missing !== []) {
                return ['status' => 'incomplete', 'missing' => $missing];
            }
            if (! $input['issue']) {
                return ['status' => 'drafted', 'result' => $this->result($input['report_id'], 'draft', 1, $at)];
            }

            $report = $this->reports->reportForUpdate($input['report_id']);
            if ($report === null || ! $this->reports->updateDraft($report, ['state' => 'issued', 'submitted_at' => $at], $at)) {
                throw new RuntimeException('The daily report draft changed while being issued.');
            }
            $result = $this->result($input['report_id'], 'issued', 1, $at);
            $eventId = (string) Str::uuid();
            $this->reports->createCommand([
                'command_id' => $input['command_id'], 'daily_report_id' => $input['report_id'], 'actor_customer_account_id' => $account->id,
                'command_fingerprint' => $fingerprint, 'result' => json_encode($result, JSON_THROW_ON_ERROR), 'created_at' => $at,
            ]);
            $this->reports->appendAudit([
                'id' => (string) Str::uuid(), 'action' => 'site.daily-report.issue', 'actor_customer_account_id' => $account->id,
                'company_id' => $account->company_id, 'project_id' => $contract->projectId, 'record_id' => $input['report_id'],
                'metadata' => json_encode(['contractId' => $contract->id, 'businessVersion' => 1], JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at,
            ]);
            $this->reports->appendOutboxMessage($this->outbox($eventId, $contract, $account->id, $account->company_id, $input['command_id'], $input['report_id'], 1, 'site.daily-report.issue', $at));

            return ['status' => 'issued', 'result' => $result];
        }, 3);
    }

    private function siteIsAvailable(?SiteContractSnapshot $contract): bool
    {
        return $contract !== null && $contract->state === 'Active' && $contract->siteActivation === 'Available';
    }

    private function authorized(string $accountId, SiteContractSnapshot $contract): bool
    {
        return $this->access->allows(new ScopedAccessRequest(
            $accountId, 'site.daily-report.submit', ScopedGrantScope::contract($contract->projectId, $contract->id),
            AppointmentRequirement::None, now(), self::SUBMIT_ROLES, phase: 'Execution', recordState: 'draft',
        ));
    }

    /** @param list<string> $ids */
    private function photosAreExact(array $ids, SiteContractSnapshot $contract, string $accountId, string $companyId, string $reportId): bool
    {
        if (count($ids) !== count(array_unique($ids))) {
            return false;
        }
        foreach ($ids as $id) {
            $version = $this->fileVersions->findOriginalVersionForOwner($id, $contract->projectId, $companyId, 'daily-report-photo', $reportId, 1, $contract->id);
            if (! $this->photoBelongsToReport($version, $contract, $accountId, $companyId, $reportId)) {
                return false;
            }
        }

        return true;
    }

    private function photoBelongsToReport(?FileVersionMetadata $version, SiteContractSnapshot $contract, string $accountId, string $companyId, string $reportId): bool
    {
        $scope = $version?->evidenceRef['scope'] ?? null;
        $owner = $version?->evidenceRef['owningBusinessVersion'] ?? null;

        return $version !== null && str_starts_with($version->mediaType, 'image/') && $version->uploaderActorId === $accountId
            && is_array($scope) && is_array($owner) && ($scope['projectId'] ?? null) === $contract->projectId
            && ($scope['companyId'] ?? null) === $companyId && ($scope['contractId'] ?? null) === $contract->id
            && ($owner['recordType'] ?? null) === 'daily-report-photo' && ($owner['recordId'] ?? null) === $reportId
            && (int) ($owner['businessVersion'] ?? 0) === 1;
    }

    /** @param array<string,mixed> $input
     * @return array<string,mixed> */
    private function content(array $input): array
    {
        return [
            'weather' => $input['weather'], 'labourCount' => $input['labour_count'], 'equipment' => $input['equipment'],
            'completedActivities' => $input['completed_activities'], 'ongoingActivities' => $input['ongoing_activities'],
            'issues' => $input['issues'], 'delays' => $input['delays'], 'photoFileVersionIds' => $input['photo_file_version_ids'],
        ];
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

    /** @param array<string,mixed> $input
     * @return list<string> */
    private function missing(array $input): array
    {
        $missing = [];
        if (trim($input['weather']) === '') {
            $missing[] = 'weather';
        }
        if ($input['labour_count'] === null) {
            $missing[] = 'labourCount';
        }

        return $missing;
    }

    /** @param array<string,mixed> $input */
    private function fingerprint(string $actorId, array $input): string
    {
        return hash('sha256', json_encode(['actorId' => $actorId, 'commandType' => 'site.daily-report.issue', 'command' => $input], JSON_THROW_ON_ERROR));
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

    /** @return array<string,mixed> */
    private function result(string $reportId, string $state, int $version, Carbon $at): array
    {
        return ['outcome' => 'committed', 'state' => $state, 'record_ref' => ['recordType' => 'daily-report', 'recordId' => $reportId, 'businessVersion' => $version], 'submittedAt' => $at->toISOString()];
    }

    /** @return array<string,mixed> */
    private function outbox(string $eventId, SiteContractSnapshot $contract, string $accountId, string $companyId, string $commandId, string $reportId, int $version, string $transition, Carbon $at): array
    {
        $ref = ['recordType' => 'daily-report', 'recordId' => $reportId, 'businessVersion' => $version];
        $event = [
            'eventId' => $eventId, 'eventType' => 'workflow.transition.committed', 'schemaVersion' => 2,
            'producer' => ['name' => 'site', 'version' => '0.1.0'], 'source' => $ref,
            'scope' => ['projectId' => $contract->projectId, 'contractId' => $contract->id], 'occurredAt' => $at->toISOString(), 'recordedAt' => $at->toISOString(),
            'attribution' => ['actorId' => $accountId, 'organisationId' => $companyId, 'roleReference' => 'contractor-site-engineer'],
            'correlationId' => (string) Str::uuid(), 'causationId' => $commandId,
            'payload' => ['kind' => 'workflow-transition', 'transition' => $transition, 'result' => $ref, 'evidenceRefs' => []],
        ];

        return [
            'id' => (string) Str::uuid(), 'event_id' => $eventId, 'event_type' => 'workflow.transition.committed', 'schema_version' => 2,
            'aggregate_type' => 'site.daily-report', 'aggregate_id' => $reportId, 'scope_company_id' => $companyId, 'scope_project_id' => $contract->projectId,
            'payload' => json_encode($event, JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at, 'updated_at' => $at,
        ];
    }
}
