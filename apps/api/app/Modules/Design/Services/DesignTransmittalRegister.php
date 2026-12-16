<?php

namespace App\Modules\Design\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\Projects\ProjectReadReferenceReader;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/**
 * Stitch S05 / S06: the project's transmittal register and one transmittal's record, read-only.
 *
 * Who sees what (same rules as the drawing register):
 * - the Owner company sees issued transmittals; the consultant company sees its own, drafts included;
 * - a person sees a transmittal only when it holds at least one drawing in a discipline they may read, and
 *   drawings in other disciplines are left out (only their number is given);
 * - the names of the Owner's assigned reviewers are shown to the Owner company only.
 */
final readonly class DesignTransmittalRegister
{
    public const LIST_LIMIT = 500;

    /** @var list<string> */
    private const ALL_DISCIPLINES = ['architectural', 'structural', 'mep', 'low-current', 'civil'];

    /** Revision statuses that end the review of that drawing revision. */
    private const DECIDED = ['approved', 'rejected'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ProjectReadReferenceReader $projects,
        private DesignWorkspaceAccess $access,
    ) {}

    /** @return array{status:'available',viewerSide:string,canCompose:bool,items:list<array<string,mixed>>,truncated:bool}|array{status:'not-found'} */
    public function list(User $user, string $projectId): array
    {
        $viewer = $this->viewer($user, $projectId);
        if ($viewer === null) {
            return ['status' => 'not-found'];
        }

        $rows = $this->baseQuery($projectId, $viewer)
            ->orderByRaw('COALESCE(transmittals.sent_at, transmittals.created_at) DESC')
            ->orderByDesc('transmittals.id')
            ->limit(self::LIST_LIMIT + 1)
            ->get();
        $truncated = $rows->count() > self::LIST_LIMIT;
        $statuses = $this->revisionStatuses($rows->all());

        $items = [];
        foreach ($rows->take(self::LIST_LIMIT) as $row) {
            $item = $this->summary($row, $viewer, $statuses);
            if ($item !== null) {
                $items[] = $item;
            }
        }

        return [
            'status' => 'available',
            'viewerSide' => $viewer['side'],
            'canCompose' => $this->canCompose($user, $projectId, $viewer),
            'items' => $items,
            'truncated' => $truncated,
        ];
    }

    /**
     * Owner request 16 Dec 2026: the register offers "New transmittal" only to someone who could issue one, the
     * consultant's document controller in at least one of the disciplines they can see.
     *
     * @param  array{side:string,companyId:string,disciplines:list<string>}  $viewer
     */
    private function canCompose(User $user, string $projectId, array $viewer): bool
    {
        if ($viewer['side'] !== 'consultant') {
            return false;
        }
        foreach ($viewer['disciplines'] as $discipline) {
            if ($this->authority->canPerformProjectAction(
                $user,
                'design.transmittal.issue',
                $projectId,
                AppointmentRequirement::Design,
                ['consultant-document-controller'],
                phase: 'Design',
                designDisciplines: [$discipline],
            )) {
                return true;
            }
        }

        return false;
    }

    /** @return array{status:'available',viewerSide:string,transmittal:array<string,mixed>}|array{status:'not-found'} */
    public function show(User $user, string $projectId, string $transmittalId): array
    {
        $viewer = $this->viewer($user, $projectId);
        if ($viewer === null) {
            return ['status' => 'not-found'];
        }
        $row = $this->baseQuery($projectId, $viewer)->where('transmittals.id', $transmittalId)->first();
        if ($row === null) {
            return ['status' => 'not-found'];
        }
        $statuses = $this->revisionStatuses([$row]);
        $summary = $this->summary($row, $viewer, $statuses);
        if ($summary === null) {
            return ['status' => 'not-found'];
        }

        $snapshot = $this->visibleSnapshot($row, $viewer['disciplines']);
        $drawings = DB::table('design_drawings')
            ->where('project_id', $projectId)
            ->whereIn('id', array_values(array_unique(array_column($snapshot, 'drawing_id'))))
            ->get(['id', 'drawing_number', 'title'])
            ->keyBy('id');
        $documents = [];
        foreach ($snapshot as $revision) {
            $drawing = $drawings->get($revision['drawing_id']);
            $documents[] = [
                'revisionId' => $revision['revision_id'],
                'drawingId' => $revision['drawing_id'],
                'drawingNumber' => $drawing?->drawing_number,
                'title' => $drawing?->title,
                'discipline' => $revision['discipline'],
                'revisionCode' => $revision['revision_code'],
                'currentStatus' => $statuses[$revision['revision_id']] ?? null,
            ];
        }

        $reviewers = [];
        if ($viewer['side'] === 'owner' && $row->receipt_id !== null) {
            $reviewers = DB::table('design_transmittal_review_assignments as assignments')
                ->join('customer_accounts as accounts', 'accounts.id', '=', 'assignments.reviewer_customer_account_id')
                ->where('assignments.transmittal_id', $row->id)
                ->orderBy('accounts.label')
                ->get(['accounts.label', 'assignments.assigned_at'])
                ->map(fn (object $assignment): array => [
                    'label' => (string) $assignment->label,
                    'assignedAt' => $this->iso($assignment->assigned_at),
                ])
                ->all();
        }

        return [
            'status' => 'available',
            'viewerSide' => $viewer['side'],
            'transmittal' => [
                ...$summary,
                'createdAt' => $this->iso($row->created_at),
                'createdByLabel' => $row->created_by_label,
                'issuedByLabel' => $row->issued_by_label,
                'receivedByLabel' => $row->received_by_label,
                'hasCoverLetter' => $row->cover_letter_file_version_id !== null,
                'documents' => $documents,
                'reviewers' => $reviewers,
            ],
        ];
    }

    /** @return array{side:'owner'|'consultant',companyId:string,disciplines:list<string>}|null */
    private function viewer(User $user, string $projectId): ?array
    {
        $account = $this->authority->customerAccountFor($user);
        $project = $this->projects->find($projectId);
        if ($account === null || $project === null) {
            return null;
        }
        $side = $project->ownerCompanyId === $account->company_id ? 'owner' : 'consultant';
        $disciplines = $this->access->visibleDisciplinesForCurrentUser($user, $projectId);
        // The Owner Document Controller logs receipt of every issued package, so it reads the whole register.
        if ($disciplines === [] && $side === 'owner' && $this->authority->roleForProjectAction(
            $user,
            'design.transmittal.receive',
            $projectId,
            AppointmentRequirement::None,
            ['owner-document-controller'],
            phase: 'Design',
        ) === 'owner-document-controller') {
            $disciplines = self::ALL_DISCIPLINES;
        }
        if ($disciplines === []) {
            return null;
        }

        return [
            'side' => $side,
            'companyId' => (string) $account->company_id,
            'disciplines' => $disciplines,
        ];
    }

    /** @param array{side:string,companyId:string,disciplines:list<string>} $viewer */
    private function baseQuery(string $projectId, array $viewer): Builder
    {
        $query = DB::table('design_transmittals as transmittals')
            ->leftJoin('design_transmittal_receipts as receipts', 'receipts.transmittal_id', '=', 'transmittals.id')
            ->join('companies as consultant', 'consultant.id', '=', 'transmittals.consultant_company_id')
            ->join('companies as recipient', 'recipient.id', '=', 'transmittals.recipient_company_id')
            ->join('customer_accounts as creator', 'creator.id', '=', 'transmittals.created_by_customer_account_id')
            ->leftJoin('customer_accounts as issuer', 'issuer.id', '=', 'transmittals.issued_by_customer_account_id')
            ->leftJoin('customer_accounts as receiver', 'receiver.id', '=', 'receipts.received_by_customer_account_id')
            ->where('transmittals.project_id', $projectId)
            ->select([
                'transmittals.id',
                'transmittals.project_id',
                'transmittals.status',
                'transmittals.issue_number',
                'transmittals.sent_at',
                'transmittals.created_at',
                'transmittals.included_revision_snapshot',
                'transmittals.cover_letter_file_version_id',
                'consultant.label as consultant_label',
                'recipient.label as recipient_label',
                'creator.label as created_by_label',
                'issuer.label as issued_by_label',
                'receiver.label as received_by_label',
                'receipts.id as receipt_id',
                'receipts.received_at',
                'receipts.review_due_at',
            ]);

        return $viewer['side'] === 'owner'
            ? $query->where('transmittals.recipient_company_id', $viewer['companyId'])->where('transmittals.status', 'sent')
            : $query->where('transmittals.consultant_company_id', $viewer['companyId']);
    }

    /**
     * @param  array{side:string,companyId:string,disciplines:list<string>}  $viewer
     * @param  array<string,string>  $statuses
     * @return array<string,mixed>|null
     */
    private function summary(object $row, array $viewer, array $statuses): ?array
    {
        $all = $this->snapshot($row);
        $visible = $this->visibleSnapshot($row, $viewer['disciplines']);
        if ($visible === []) {
            return null;
        }
        $decided = count(array_filter($visible, static fn (array $revision): bool => in_array($statuses[$revision['revision_id']] ?? null, self::DECIDED, true)));
        $dueAt = $row->review_due_at === null ? null : CarbonImmutable::parse($row->review_due_at);
        $stage = match (true) {
            $row->status !== 'sent' => 'draft',
            $row->receipt_id === null => 'awaiting-receipt',
            $decided === count($visible) => 'decided',
            default => 'under-review',
        };

        return [
            'transmittalId' => $row->id,
            'issueNumber' => $row->issue_number,
            'stage' => $stage,
            'consultantLabel' => (string) $row->consultant_label,
            'recipientLabel' => (string) $row->recipient_label,
            'disciplines' => array_values(array_unique(array_column($visible, 'discipline'))),
            'drawingCount' => count($visible),
            'hiddenDrawingCount' => count($all) - count($visible),
            'decidedDrawingCount' => $decided,
            'sentAt' => $this->iso($row->sent_at),
            'receivedAt' => $this->iso($row->received_at),
            'reviewDueAt' => $dueAt?->toISOString(),
            'overdue' => $dueAt !== null && $stage === 'under-review' && $dueAt->isPast(),
        ];
    }

    /** @return list<array{revision_id:string,drawing_id:string,discipline:string,revision_code:string}> */
    private function snapshot(object $row): array
    {
        $snapshot = json_decode((string) $row->included_revision_snapshot, true, 512, JSON_THROW_ON_ERROR);

        return is_array($snapshot) ? array_values($snapshot) : [];
    }

    /**
     * @param  list<string>  $disciplines
     * @return list<array{revision_id:string,drawing_id:string,discipline:string,revision_code:string}>
     */
    private function visibleSnapshot(object $row, array $disciplines): array
    {
        return array_values(array_filter(
            $this->snapshot($row),
            static fn (array $revision): bool => in_array($revision['discipline'], $disciplines, true),
        ));
    }

    /**
     * @param  list<object>  $rows
     * @return array<string,string> revision id => current status
     */
    private function revisionStatuses(array $rows): array
    {
        $ids = [];
        foreach ($rows as $row) {
            foreach ($this->snapshot($row) as $revision) {
                $ids[] = $revision['revision_id'];
            }
        }
        if ($ids === []) {
            return [];
        }

        return DB::table('design_drawing_revisions')
            ->whereIn('id', array_values(array_unique($ids)))
            ->pluck('status', 'id')
            ->map(static fn ($status): string => (string) $status)
            ->all();
    }

    private function iso(mixed $value): ?string
    {
        return $value === null ? null : CarbonImmutable::parse((string) $value)->toISOString();
    }
}
