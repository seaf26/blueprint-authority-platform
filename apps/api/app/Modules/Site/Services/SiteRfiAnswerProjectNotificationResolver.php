<?php

namespace App\Modules\Site\Services;

use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\ProjectNotifications\Contracts\ProjectNotificationEventSourceResolver;
use App\Modules\ProjectNotifications\Contracts\ProjectNotificationInboxAccessResolver;
use App\Modules\Site\Repositories\Contracts\SiteRfiRepository;
use App\Support\Json;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use JsonException;

final readonly class SiteRfiAnswerProjectNotificationResolver implements ProjectNotificationEventSourceResolver, ProjectNotificationInboxAccessResolver
{
    public const SOURCE_TYPE = 'site.rfi.answer';

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private SiteRfiRepository $rfis,
    ) {}

    public function sourceType(): string
    {
        return self::SOURCE_TYPE;
    }

    public function canReadInbox(string $projectId, string $recipientAccountId): bool
    {
        if (! Str::isUuid($projectId) || ! Str::isUuid($recipientAccountId)) {
            return false;
        }
        $account = $this->authority->activeCustomerAccountForId($recipientAccountId);
        if ($account === null || ! in_array('Contractor', $account->company->company_types, true)) {
            return false;
        }

        foreach ($this->contracts->activeSiteContractsForProject($projectId) as $contract) {
            if ($contract->state !== 'Active' || $contract->siteActivation !== 'Available'
                || $contract->awardedCompanyId !== $account->company_id) {
                continue;
            }
            foreach (DB::table('site_rfis')->where('project_id', $projectId)->where('contract_id', $contract->id)
                ->where('submitted_by_customer_account_id', $account->id)->where('state', 'answered')->get(['id']) as $row) {
                if ($this->currentNotice($projectId, (string) $row->id, $recipientAccountId) !== null) {
                    return true;
                }
            }
        }

        return false;
    }

    /** @return array{code:string,targetPath:string}|null */
    public function resolve(string $projectId, string $sourceId, int $businessVersion, string $recipientAccountId): ?array
    {
        // An RFI answer is exposed only when its immutable committed transition is pinned.
        return null;
    }

    /** @return array{code:string,targetPath:string}|null */
    public function resolveForEvent(string $projectId, string $sourceId, int $businessVersion, string $recipientAccountId, string $sourceEventId): ?array
    {
        if (! Str::isUuid($projectId) || ! Str::isUuid($sourceId) || ! Str::isUuid($recipientAccountId)
            || ! Str::isUuid($sourceEventId) || $businessVersion < 1) {
            return null;
        }

        $rfi = $this->rfis->rfi($sourceId);
        if ($rfi === null) {
            return null;
        }
        $event = DB::table('outbox_messages')
            ->where('event_id', $sourceEventId)
            ->where('event_type', 'workflow.transition.committed')
            ->where('aggregate_type', 'site.rfi')
            ->where('aggregate_id', $sourceId)
            ->where('scope_project_id', $projectId)
            ->first(['scope_company_id', 'payload']);
        if ($event === null) {
            return null;
        }

        try {
            $payload = json_decode((string) $event->payload, true, 512, JSON_THROW_ON_ERROR);
        } catch (JsonException) {
            return null;
        }
        $record = ['recordType' => 'site-rfi', 'recordId' => $sourceId, 'businessVersion' => $businessVersion];
        $commandId = is_array($payload) ? ($payload['causationId'] ?? null) : null;
        $command = is_string($commandId) ? DB::table('site_rfi_commands')->where('command_id', $commandId)->first() : null;
        $answer = $this->rfis->answer($sourceId);
        if (! is_array($payload) || ! is_array($payload['producer'] ?? null) || ! is_array($payload['scope'] ?? null)
            || ! is_array($payload['payload'] ?? null) || ($payload['eventId'] ?? null) !== $sourceEventId
            || ($payload['eventType'] ?? null) !== 'workflow.transition.committed' || ($payload['schemaVersion'] ?? null) !== 2
            || ($payload['producer']['name'] ?? null) !== 'site' || ($payload['payload']['transition'] ?? null) !== 'site.rfi.answer'
            || ($payload['scope']['projectId'] ?? null) !== $projectId
            || ! Json::sameValue($payload['source'] ?? null, $record) || ! Json::sameValue($payload['payload']['result'] ?? null, $record)
            || $command === null || $command->action !== 'answer' || $command->rfi_id !== $sourceId
            || $answer === null || $command->actor_customer_account_id !== $answer->responded_by_customer_account_id
            || $event->scope_company_id !== $answer->responded_by_company_id) {
            return null;
        }

        return $this->currentNotice($projectId, $sourceId, $recipientAccountId, $businessVersion);
    }

    /** @return array{code:string,targetPath:string}|null */
    private function currentNotice(string $projectId, string $rfiId, string $recipientAccountId, ?int $businessVersion = null): ?array
    {
        $account = $this->authority->activeCustomerAccountForId($recipientAccountId);
        $rfi = $this->rfis->rfi($rfiId);
        $contract = $rfi === null ? null : $this->contracts->contractForSite($rfi->contract_id);
        $answer = $rfi === null ? null : $this->rfis->answer($rfi->id);
        $drawingRefs = $rfi === null ? null : json_decode((string) $rfi->drawing_refs, true);
        if ($account === null || ! in_array('Contractor', $account->company->company_types, true)
            || $rfi === null || $answer === null || $contract === null || $rfi->project_id !== $projectId
            || $contract->projectId !== $projectId || $contract->state !== 'Active' || $contract->siteActivation !== 'Available'
            || $contract->awardedCompanyId !== $account->company_id || $rfi->submitted_by_company_id !== $account->company_id
            || $rfi->submitted_by_customer_account_id !== $account->id || $rfi->state !== 'answered'
            || (int) $rfi->contract_business_version !== $contract->businessVersion
            || ($businessVersion !== null && (int) $rfi->business_version !== $businessVersion)
            || $answer->issued_at === null || (int) $answer->business_version !== 1
            || ! is_array($drawingRefs) || count($drawingRefs) !== 1 || ! is_array($drawingRefs[0])
            || ($drawingRefs[0]['recordType'] ?? null) !== 'shop-drawing' || ! is_string($drawingRefs[0]['recordId'] ?? null)
            || ! is_int($drawingRefs[0]['businessVersion'] ?? null)) {
            return null;
        }
        $drawing = $this->rfis->contractorDrawing($drawingRefs[0]['recordId']);
        if ($drawing === null || $drawing->project_id !== $projectId || $drawing->contract_id !== $contract->id
            || $drawing->contractor_company_id !== $contract->awardedCompanyId || $drawing->status !== 'approved-for-field'
            || $drawing->discipline === null || (int) $drawing->business_version !== $drawingRefs[0]['businessVersion']
            || (int) $drawing->contract_business_version !== $contract->businessVersion
            || ! $this->access->allows(new ScopedAccessRequest(
                $account->id,
                'site.rfi.read',
                ScopedGrantScope::contract($projectId, $contract->id),
                AppointmentRequirement::None,
                now(),
                ['contractor-site-engineer'],
                phase: 'Execution',
                discipline: $drawing->discipline,
                recordState: 'answered',
            ))) {
            return null;
        }

        return [
            'code' => 'site-rfi-answer-issued',
            'targetPath' => '/dashboard/site?projectId='.$projectId.'&contractId='.$contract->id.'#site-rfi-'.$rfi->id,
        ];
    }
}
