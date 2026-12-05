<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\Design\Services\DesignSiteNoteOperations;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Contracts\ApprovedContractFieldDocumentReader;
use App\Modules\Site\DTOs\ApprovedContractFieldDocument;

/**
 * Site-attention notes (spec 300, phase 2) as seen from the contract's current field drawing.
 *
 * The notes belong to the Design revision behind that field drawing. Reading follows the same contract
 * read access as the field drawing itself, so site engineers see what the design side flagged. Adding and
 * withdrawing is the Resident Engineer's (owner decision 2026-12-02). Notes are information only: nothing
 * here blocks, approves or releases any work.
 */
final readonly class SiteFieldDrawingNotes
{
    private const MANAGE_PERMISSION = 'site.drawing.note.manage';

    private const MANAGE_ROLES = ['execution-resident-engineer'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private ApprovedContractFieldDocumentReader $fieldDocuments,
        private DesignSiteNoteOperations $notes,
    ) {}

    /** @return array{can_manage: bool, notes: list<array<string, mixed>>}|null Null conceals an unreadable contract or drawing. */
    public function list(User $user, string $contractId, string $shopDrawingId): ?array
    {
        $context = $this->context($user, $contractId, $shopDrawingId);
        if ($context === null) {
            return null;
        }

        return [
            'can_manage' => $this->canManage($context['account'], $context['contract']),
            'notes' => $this->notes->list($context['contract']->projectId, $context['document']->designRevisionId),
        ];
    }

    /**
     * Resident Engineer notes are not pinned: the Site screen shows no Design model to place a pin on.
     *
     * @param  array{command_id: string, category: string, title: string, body: string}  $input
     * @return array{status: 'created'|'replayed'|'not-found'|'forbidden'|'conflict', note?: array<string, mixed>}
     */
    public function create(User $user, string $contractId, string $shopDrawingId, array $input): array
    {
        $context = $this->context($user, $contractId, $shopDrawingId);
        if ($context === null) {
            return ['status' => 'not-found'];
        }
        if (! $this->canManage($context['account'], $context['contract'])) {
            return ['status' => 'forbidden'];
        }

        $document = $context['document'];

        return $this->notes->create(
            $context['account'],
            $context['contract']->projectId,
            $document->designDrawingId,
            $document->designRevisionId,
            $input + ['anchor' => null],
            ['contractId' => $context['contract']->id, 'shopDrawingId' => $document->shopDrawingId],
        );
    }

    /** @return array{status: 'withdrawn'|'replayed'|'not-found'|'forbidden', note?: array<string, mixed>} */
    public function withdraw(User $user, string $contractId, string $shopDrawingId, string $noteId, string $reason): array
    {
        $context = $this->context($user, $contractId, $shopDrawingId);
        if ($context === null) {
            return ['status' => 'not-found'];
        }
        if (! $this->canManage($context['account'], $context['contract'])) {
            return ['status' => 'forbidden'];
        }

        $document = $context['document'];

        return $this->notes->withdraw(
            $context['account'],
            $context['contract']->projectId,
            $document->designDrawingId,
            $document->designRevisionId,
            $noteId,
            $reason,
            ['contractId' => $context['contract']->id, 'shopDrawingId' => $document->shopDrawingId],
        );
    }

    /** @return array{account: CustomerAccount, contract: SiteContractSnapshot, document: ApprovedContractFieldDocument}|null */
    private function context(User $user, string $contractId, string $shopDrawingId): ?array
    {
        $account = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if ($account === null || $contract === null || $contract->state !== 'Active' || $contract->siteActivation !== 'Available') {
            return null;
        }

        // Same read access as the field drawing file: a contract party, or a Consultant with an Execution appointment.
        $party = in_array($account->company_id, [$contract->ownerCompanyId, $contract->awardedCompanyId], true);
        $companyTypes = $account->company?->company_types;
        if ((! $party && (! is_array($companyTypes) || ! in_array('Consultant', $companyTypes, true)))
            || ! $this->access->allows(new ScopedAccessRequest(
                $account->id,
                'contract.read',
                ScopedGrantScope::contract($contract->projectId, $contract->id),
                $party ? AppointmentRequirement::None : AppointmentRequirement::Execution,
                now(),
                phase: 'Contracts',
                recordState: $contract->state,
            ))) {
            return null;
        }

        foreach ($this->fieldDocuments->currentForContract($contract->id, $contract->businessVersion) as $document) {
            if ($document->shopDrawingId === $shopDrawingId) {
                // The Design revision must still be a real revision of that drawing in this project.
                return $this->notes->disciplineOf($contract->projectId, $document->designDrawingId, $document->designRevisionId) === null
                    ? null
                    : ['account' => $account, 'contract' => $contract, 'document' => $document];
            }
        }

        return null;
    }

    private function canManage(CustomerAccount $account, SiteContractSnapshot $contract): bool
    {
        return $this->access->allows(new ScopedAccessRequest(
            $account->id,
            self::MANAGE_PERMISSION,
            ScopedGrantScope::contract($contract->projectId, $contract->id),
            AppointmentRequirement::Execution,
            now(),
            self::MANAGE_ROLES,
            phase: 'Execution',
            recordState: $contract->state,
        ));
    }
}
