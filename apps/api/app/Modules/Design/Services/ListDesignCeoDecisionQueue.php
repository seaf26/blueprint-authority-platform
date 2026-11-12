<?php

namespace App\Modules\Design\Services;

use App\Models\User;
use App\Modules\Design\Repositories\Contracts\DesignDecisionRepository;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Carbon\CarbonImmutable;

final readonly class ListDesignCeoDecisionQueue
{
    /** @var list<string> */
    private const DISCIPLINES = ['architectural', 'structural', 'mep', 'low-current', 'civil'];

    public function __construct(
        private DesignDecisionService $decisions,
        private DesignDecisionRepository $repository,
        private CurrentCustomerAuthority $authority,
    ) {}

    /** @return array{project_id:string,items:list<array<string,mixed>>}|null */
    public function forCurrentUser(User $user, string $projectId): ?array
    {
        $capabilities = [];
        foreach (self::DISCIPLINES as $discipline) {
            $canApprove = $this->decisions->currentUserCanDecideAsCeoOnDiscipline($user, $projectId, $discipline, 'design.ceo.approve');
            $canReject = $this->decisions->currentUserCanDecideAsCeoOnDiscipline($user, $projectId, $discipline, 'design.ceo.reject');
            if ($canApprove || $canReject) {
                $capabilities[$discipline] = ['can_approve' => $canApprove, 'can_reject' => $canReject];
            }
        }
        if ($capabilities === []) {
            return null;
        }

        $actor = $this->authority->customerAccountFor($user);

        $items = [];
        foreach ($this->repository->pendingCeoDecisionRevisions($projectId) as $revision) {
            $discipline = $revision['discipline'];
            if (! isset($capabilities[$discipline])) {
                continue;
            }
            $canAct = $actor !== null && $actor->id !== $revision['signed_by_customer_account_id'];
            $items[] = [
                'revision_id' => $revision['revision_id'],
                'drawing_id' => $revision['drawing_id'],
                'status' => 'pending-ceo-approval',
                'discipline' => $discipline,
                'drawing_number' => $revision['drawing_number'],
                'drawing_title' => $revision['drawing_title'],
                'revision_code' => $revision['revision_code'],
                'business_version' => (int) $revision['business_revision'],
                'concurrency_version' => (int) $revision['record_version'],
                'technical_signoff' => [
                    'record_id' => $revision['signoff_record_id'],
                    'signed_by_customer_account_id' => $revision['signed_by_customer_account_id'],
                    'source_business_version' => (int) $revision['signoff_source_business_version'],
                    'recorded_at' => CarbonImmutable::parse((string) $revision['signed_off_at'])->toIso8601String(),
                ],
                'can_approve' => $canAct && $capabilities[$discipline]['can_approve'],
                'can_reject' => $canAct && $capabilities[$discipline]['can_reject'],
            ];
        }

        return ['project_id' => $projectId, 'items' => $items];
    }
}
