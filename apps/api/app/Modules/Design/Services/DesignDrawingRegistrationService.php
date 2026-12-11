<?php

namespace App\Modules\Design\Services;

use App\Models\User;
use App\Modules\Design\Repositories\Contracts\DesignDisciplineAssignmentRepository;
use App\Modules\Design\Repositories\Contracts\DesignDisciplineFreezeRepository;
use App\Modules\Design\Repositories\Contracts\DesignDrawingRepository;
use App\Modules\Design\Repositories\Eloquent\EloquentDesignRegistrationAuditRepository;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class DesignDrawingRegistrationService
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private DesignDrawingRepository $drawings,
        private DesignDisciplineAssignmentRepository $assignments,
        private DesignDisciplineFreezeRepository $freezes,
        private EloquentDesignRegistrationAuditRepository $audits,
    ) {}

    /** @param array{discipline: string, drawing_number: string, title: string, drawing_type: string, scale: string|null, sheet_size?: string|null, projection?: string|null, cad_reference?: string|null, command_id: string} $input */
    public function register(User $user, string $projectId, array $input): DesignDrawingRegistrationOutcome
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null || ! $this->authority->canPerformProjectAction(
            $user,
            'design.drawing.register',
            $projectId,
            AppointmentRequirement::Design,
            phase: 'Design',
            designDisciplines: [$input['discipline']],
        )) {
            return DesignDrawingRegistrationOutcome::denied();
        }

        if (! $this->assignments->isActiveFor($projectId, $account->id, $input['discipline'])) {
            return DesignDrawingRegistrationOutcome::forbidden();
        }

        $normalizedNumber = mb_strtoupper(trim($input['drawing_number']));
        $sheet = [
            'sheet_size' => $input['sheet_size'] ?? null,
            'projection' => $input['projection'] ?? null,
            'cad_reference' => $input['cad_reference'] ?? null,
        ];
        $fingerprintInput = [
            'projectId' => $projectId,
            'discipline' => $input['discipline'],
            'drawingNumber' => $normalizedNumber,
            'title' => trim($input['title']),
            'drawingType' => trim($input['drawing_type']),
            'scale' => $input['scale'] === null ? null : trim($input['scale']),
        ];
        // Sheet details join the fingerprint only when given, so retries of earlier commands still replay.
        if (array_filter($sheet, static fn (?string $value): bool => $value !== null) !== []) {
            $fingerprintInput['sheet'] = $sheet;
        }
        $fingerprint = hash('sha256', json_encode($fingerprintInput, JSON_THROW_ON_ERROR));

        try {
            return DB::transaction(function () use ($user, $account, $projectId, $input, $normalizedNumber, $fingerprint, $sheet): DesignDrawingRegistrationOutcome {
                $authorizationFailure = $this->currentWriteAuthorizationFailure($user, $account, $projectId, $input['discipline']);
                if ($authorizationFailure !== null) {
                    return $authorizationFailure;
                }

                $retry = $this->drawings->findByCommandId($input['command_id']);
                if ($retry !== null) {
                    return hash_equals($retry->command_fingerprint, $fingerprint)
                        ? DesignDrawingRegistrationOutcome::replayed($retry)
                        : DesignDrawingRegistrationOutcome::retryConflict();
                }

                if ($this->freezes->isFrozenForUpdate($projectId, $input['discipline'])) {
                    return DesignDrawingRegistrationOutcome::frozen();
                }

                $duplicate = $this->drawings->findByProjectNumber($projectId, $normalizedNumber);
                if ($duplicate !== null) {
                    return DesignDrawingRegistrationOutcome::duplicate($duplicate);
                }

                $drawing = $this->drawings->create([
                    'id' => (string) Str::uuid(),
                    'project_id' => $projectId,
                    'discipline' => $input['discipline'],
                    'drawing_number' => trim($input['drawing_number']),
                    'drawing_number_normalized' => $normalizedNumber,
                    'title' => trim($input['title']),
                    'drawing_type' => trim($input['drawing_type']),
                    'scale' => $input['scale'] === null ? null : trim($input['scale']),
                    ...$sheet,
                    'status' => 'draft',
                    'command_id' => $input['command_id'],
                    'command_fingerprint' => $fingerprint,
                    'registered_by_customer_account_id' => $account->id,
                    'record_version' => 1,
                    'business_revision' => 1,
                    'registered_at' => now(),
                ]);

                $this->audits->record($drawing, $account->id, $account->company_id);

                return DesignDrawingRegistrationOutcome::created($drawing);
            });
        } catch (QueryException $exception) {
            $authorizationFailure = $this->currentWriteAuthorizationFailure($user, $account, $projectId, $input['discipline']);
            if ($authorizationFailure !== null) {
                return $authorizationFailure;
            }

            // The unique indexes serialize concurrent duplicate numbers and command retries.
            $retry = $this->drawings->findByCommandId($input['command_id']);
            if ($retry !== null) {
                return hash_equals($retry->command_fingerprint, $fingerprint)
                    ? DesignDrawingRegistrationOutcome::replayed($retry)
                    : DesignDrawingRegistrationOutcome::retryConflict();
            }

            $duplicate = $this->drawings->findByProjectNumber($projectId, $normalizedNumber);
            if ($duplicate !== null) {
                return DesignDrawingRegistrationOutcome::duplicate($duplicate);
            }

            throw $exception;
        }
    }

    private function currentWriteAuthorizationFailure(
        User $user,
        CustomerAccount $actor,
        string $projectId,
        string $discipline,
    ): ?DesignDrawingRegistrationOutcome {
        $currentAccount = $this->authority->customerAccountFor($user);
        if ($currentAccount === null
            || $currentAccount->id !== $actor->id
            || $currentAccount->company_id !== $actor->company_id
            || ! $this->authority->canPerformProjectAction(
                $user,
                'design.drawing.register',
                $projectId,
                AppointmentRequirement::Design,
                phase: 'Design',
                designDisciplines: [$discipline],
            )) {
            return DesignDrawingRegistrationOutcome::denied();
        }
        if (! $this->assignments->isActiveFor($projectId, $currentAccount->id, $discipline)) {
            return DesignDrawingRegistrationOutcome::forbidden();
        }

        return null;
    }
}
