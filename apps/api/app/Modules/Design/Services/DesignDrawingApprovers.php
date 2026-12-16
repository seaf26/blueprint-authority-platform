<?php

namespace App\Modules\Design\Services;

use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Support\Facades\DB;

/**
 * Owner request 16 Dec 2026: designers see by name who sends their drawing to the owner, who receives it, who
 * signs it off and who approves it. Names come from active role grants, kept only when the person passes the
 * same permission check the action itself uses, so the page never names someone who could not act.
 */
final readonly class DesignDrawingApprovers
{
    public function __construct(private CurrentCustomerAuthority $authority) {}

    /**
     * @param  list<string>  $revisionIds
     * @return array{send:list<string>,receive:list<string>,technical:list<string>,ceo:list<string>,assigned:array<string,list<string>>}
     */
    public function forDrawing(string $projectId, string $discipline, array $revisionIds): array
    {
        return [
            'send' => $this->names($projectId, 'consultant-document-controller', 'design.transmittal.issue', AppointmentRequirement::Design, [$discipline]),
            'receive' => $this->names($projectId, 'owner-document-controller', 'design.transmittal.receive', AppointmentRequirement::None, null),
            'technical' => $this->names($projectId, 'owner-technical-reviewer', 'design.signoff.record', AppointmentRequirement::None, [$discipline]),
            'ceo' => $this->names($projectId, 'owner-ceo', 'design.ceo.approve', AppointmentRequirement::None, [$discipline]),
            'assigned' => $this->assignedReviewers($projectId, $revisionIds),
        ];
    }

    /** @param list<string>|null $disciplines
     * @return list<string>
     */
    private function names(string $projectId, string $role, string $permission, AppointmentRequirement $requirement, ?array $disciplines): array
    {
        $accountIds = DB::table('scoped_access_grants')
            ->where('role_id', $role)
            ->where('status', 'active')
            ->whereNull('revoked_at')
            ->where(fn ($query) => $query->where('scope_project_id', $projectId)->orWhere('scope_kind', 'company'))
            ->distinct()
            ->pluck('customer_account_id');
        $allowed = [];
        foreach ($accountIds as $accountId) {
            if ($this->authority->customerAccountCanPerformProjectAction(
                (string) $accountId, $permission, $projectId, $requirement, [$role], phase: 'Design', designDisciplines: $disciplines,
            )) {
                $allowed[] = (string) $accountId;
            }
        }

        return $this->labels($allowed);
    }

    /** @param list<string> $revisionIds
     * @return array<string, list<string>>
     */
    private function assignedReviewers(string $projectId, array $revisionIds): array
    {
        if ($revisionIds === []) {
            return [];
        }
        $rows = DB::table('design_transmittals as transmittals')
            ->join('design_transmittal_receipts as receipts', 'receipts.transmittal_id', '=', 'transmittals.id')
            ->join('design_transmittal_review_assignments as assignments', 'assignments.transmittal_id', '=', 'transmittals.id')
            ->where('transmittals.project_id', $projectId)
            ->where('transmittals.status', 'sent')
            ->get(['transmittals.included_revision_snapshot', 'assignments.reviewer_customer_account_id']);
        $byRevision = [];
        foreach ($rows as $row) {
            $snapshot = json_decode((string) $row->included_revision_snapshot, true) ?: [];
            foreach ($snapshot as $included) {
                $revisionId = $included['revision_id'] ?? null;
                if (is_string($revisionId) && in_array($revisionId, $revisionIds, true)) {
                    $byRevision[$revisionId][] = (string) $row->reviewer_customer_account_id;
                }
            }
        }
        $result = [];
        foreach ($byRevision as $revisionId => $accountIds) {
            $result[$revisionId] = $this->labels(array_values(array_unique($accountIds)));
        }

        return $result;
    }

    /** @param list<string> $accountIds
     * @return list<string>
     */
    private function labels(array $accountIds): array
    {
        if ($accountIds === []) {
            return [];
        }

        return DB::table('customer_accounts')
            ->whereIn('id', $accountIds)
            ->orderBy('label')
            ->pluck('label')
            ->map(fn ($label) => (string) $label)
            ->values()
            ->all();
    }
}
