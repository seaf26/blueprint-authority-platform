<?php

namespace App\Modules\Design\Services;

use App\Models\User;
use App\Modules\Design\Repositories\Contracts\DesignProjectDisciplineRepository;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;

final readonly class DesignDisciplineLeadAssignmentService
{
    private const PERMISSION = 'design.discipline.configure';

    private const ACTOR_ROLE = 'consultant-project-director';

    private const LEAD_PERMISSION = 'design.drawing.register';

    private const LEAD_ROLE = 'consultant-discipline-engineer';

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private DesignProjectDisciplineRepository $disciplines,
    ) {}

    /** @param array{command_id: string, expected_record_version: int, lead_customer_account_id: string} $input
     * @return array{status: string, record: array<string, mixed>|null}
     */
    public function assign(User $user, string $projectId, string $discipline, array $input): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null || ! $this->authority->canPerformProjectAction(
            $user,
            self::PERMISSION,
            $projectId,
            AppointmentRequirement::Design,
            [self::ACTOR_ROLE],
            phase: 'Design',
            designDisciplines: [$discipline],
        )) {
            return ['status' => 'denied', 'record' => null];
        }

        if (! $this->authority->customerAccountCanPerformProjectAction(
            $input['lead_customer_account_id'],
            self::LEAD_PERMISSION,
            $projectId,
            AppointmentRequirement::Design,
            [self::LEAD_ROLE],
            phase: 'Design',
            designDisciplines: [$discipline],
        )) {
            return ['status' => 'lead-ineligible', 'record' => null];
        }

        $fingerprint = hash('sha256', json_encode([
            'project_id' => $projectId,
            'discipline' => $discipline,
            'lead_customer_account_id' => $input['lead_customer_account_id'],
            'expected_record_version' => $input['expected_record_version'],
        ], JSON_THROW_ON_ERROR));

        try {
            return DB::transaction(function () use ($user, $actor, $projectId, $discipline, $input, $fingerprint): array {
                $authorizationFailure = $this->currentWritePolicyFailure(
                    $user,
                    $actor,
                    $projectId,
                    $discipline,
                    $input['lead_customer_account_id'],
                );
                if ($authorizationFailure !== null) {
                    return $authorizationFailure;
                }

                $priorCommand = $this->disciplines->findCommandReceipt($input['command_id']);
                if ($priorCommand !== null) {
                    return hash_equals($priorCommand['command_fingerprint'], $fingerprint)
                        ? ['status' => 'replayed', 'record' => $this->recordFromReceipt($priorCommand)]
                        : ['status' => 'retry-conflict', 'record' => null];
                }

                $existing = $this->disciplines->findForUpdate($projectId, $discipline);
                $currentVersion = $existing === null ? 0 : (int) $existing['record_version'];
                if ($input['expected_record_version'] !== $currentVersion) {
                    return ['status' => 'version-conflict', 'record' => null];
                }
                if ($existing !== null && $existing['state'] === 'frozen') {
                    return ['status' => 'frozen', 'record' => null];
                }

                $now = now();
                $record = $existing === null
                    ? $this->disciplines->create([
                        'project_id' => $projectId,
                        'discipline' => $discipline,
                        'lead_customer_account_id' => $input['lead_customer_account_id'],
                        'state' => 'draft',
                        'record_version' => 1,
                        'business_revision' => 1,
                        'command_id' => $input['command_id'],
                        'command_fingerprint' => $fingerprint,
                        'configured_at' => $now,
                    ])
                    : $this->disciplines->update($existing['id'], [
                        'lead_customer_account_id' => $input['lead_customer_account_id'],
                        'record_version' => $currentVersion + 1,
                        'business_revision' => ((int) $existing['business_revision']) + 1,
                        'command_id' => $input['command_id'],
                        'command_fingerprint' => $fingerprint,
                        'configured_at' => $now,
                    ]);

                $this->disciplines->assignLead($projectId, $input['lead_customer_account_id'], $discipline);
                if ($existing !== null && $existing['lead_customer_account_id'] !== $input['lead_customer_account_id']) {
                    $this->disciplines->deactivateLead($projectId, $existing['lead_customer_account_id'], $discipline);
                }
                $this->disciplines->saveCommandReceipt([
                    'command_id' => $input['command_id'],
                    'command_fingerprint' => $fingerprint,
                    'record_id' => $record['id'],
                    'project_id' => $projectId,
                    'discipline' => $discipline,
                    'lead_customer_account_id' => $record['lead_customer_account_id'],
                    'state' => $record['state'],
                    'record_version' => $record['record_version'],
                    'business_revision' => $record['business_revision'],
                ]);
                $this->disciplines->recordChange([
                    'action' => self::PERMISSION,
                    'actorId' => $actor->id,
                    'companyId' => $actor->company_id,
                    'projectId' => $projectId,
                    'recordId' => $record['id'],
                    'commandId' => $input['command_id'],
                    'metadata' => [
                        'discipline' => $discipline,
                        'lead_customer_account_id' => $input['lead_customer_account_id'],
                        'previous_lead_customer_account_id' => $existing['lead_customer_account_id'] ?? null,
                        'record_version' => $record['record_version'],
                    ],
                    'result' => $record,
                ]);

                return ['status' => 'assigned', 'record' => $record];
            });
        } catch (QueryException $exception) {
            $authorizationFailure = $this->currentWritePolicyFailure(
                $user,
                $actor,
                $projectId,
                $discipline,
                $input['lead_customer_account_id'],
            );
            if ($authorizationFailure !== null) {
                return $authorizationFailure;
            }

            $priorCommand = $this->disciplines->findCommandReceipt($input['command_id']);
            if ($priorCommand !== null) {
                return hash_equals($priorCommand['command_fingerprint'], $fingerprint)
                    ? ['status' => 'replayed', 'record' => $this->recordFromReceipt($priorCommand)]
                    : ['status' => 'retry-conflict', 'record' => null];
            }

            throw $exception;
        }
    }

    /** @return array{status:string,record:null}|null */
    private function currentWritePolicyFailure(
        User $user,
        CustomerAccount $actor,
        string $projectId,
        string $discipline,
        string $leadAccountId,
    ): ?array {
        $currentActor = $this->authority->customerAccountFor($user);
        if ($currentActor === null || $currentActor->id !== $actor->id
            || $currentActor->company_id !== $actor->company_id
            || ! $this->authority->customerAccountCanPerformProjectAction(
                $currentActor->id,
                self::PERMISSION,
                $projectId,
                AppointmentRequirement::Design,
                [self::ACTOR_ROLE],
                phase: 'Design',
                designDisciplines: [$discipline],
            )) {
            return ['status' => 'denied', 'record' => null];
        }

        if (! $this->authority->customerAccountCanPerformProjectAction(
            $leadAccountId,
            self::LEAD_PERMISSION,
            $projectId,
            AppointmentRequirement::Design,
            [self::LEAD_ROLE],
            phase: 'Design',
            designDisciplines: [$discipline],
        )) {
            return ['status' => 'lead-ineligible', 'record' => null];
        }

        return null;
    }

    /** @param array<string, mixed> $receipt
     * @return array<string, mixed>
     */
    private function recordFromReceipt(array $receipt): array
    {
        return [
            'id' => $receipt['record_id'],
            'project_id' => $receipt['project_id'],
            'discipline' => $receipt['discipline'],
            'lead_customer_account_id' => $receipt['lead_customer_account_id'],
            'state' => $receipt['state'],
            'record_version' => $receipt['record_version'],
            'business_revision' => $receipt['business_revision'],
        ];
    }
}
