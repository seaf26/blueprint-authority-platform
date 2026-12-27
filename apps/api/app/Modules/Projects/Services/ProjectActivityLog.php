<?php

namespace App\Modules\Projects\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Projects\ProjectReadReferenceReader;
use App\Modules\IdentityAccess\Repositories\Contracts\ScopedAccessGrantRepository;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\IdentityAccess\Services\PermittedProjectAccess;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/**
 * Stitch S15: the project's activity log, read-only, built from the audit rows each phase already writes.
 *
 * Owner decision 2026-12-06 ("Owner sees all"):
 * - the project owner's company sees every company's recorded actions, except other companies' tender actions,
 *   so sealed bids and who registered or bid are never revealed;
 * - any other company sees only actions by its own company.
 * Only who did what, when and on which record is returned; audit metadata is never exposed.
 */
final readonly class ProjectActivityLog
{
    public const PAGE_SIZE = 50;

    public const PHASES = ['project', 'design', 'tender', 'contract', 'site', 'payments'];

    /**
     * Audit tables read, with how each one names its record, contract and company.
     * A null company column means the actor's company is used; a null phase means the table has a phase column.
     *
     * @var list<array{table:string,phase:string|null,record:string,contract:string|null,company:string|null}>
     */
    private const SOURCES = [
        ['table' => 'project_creation_audits', 'phase' => 'project', 'record' => 'project_id', 'contract' => null, 'company' => 'company_id'],
        ['table' => 'project_settings_audits', 'phase' => 'project', 'record' => 'project_id', 'contract' => null, 'company' => 'company_id'],
        ['table' => 'project_profile_audits', 'phase' => 'project', 'record' => 'project_id', 'contract' => null, 'company' => 'company_id'],
        ['table' => 'consultant_appointment_audits', 'phase' => 'project', 'record' => 'appointment_id', 'contract' => 'contract_id', 'company' => null],
        ['table' => 'design_audits', 'phase' => 'design', 'record' => 'record_id', 'contract' => null, 'company' => 'company_id'],
        ['table' => 'tender_package_audits', 'phase' => 'tender', 'record' => 'tender_package_id', 'contract' => null, 'company' => 'company_id'],
        ['table' => 'contract_site_handover_audits', 'phase' => 'contract', 'record' => 'record_id', 'contract' => null, 'company' => 'company_id'],
        ['table' => 'contract_programme_audits', 'phase' => 'contract', 'record' => 'programme_id', 'contract' => 'contract_id', 'company' => null],
        ['table' => 'contract_completion_audits', 'phase' => 'contract', 'record' => 'record_id', 'contract' => 'contract_id', 'company' => 'company_id'],
        ['table' => 'site_audits', 'phase' => 'site', 'record' => 'record_id', 'contract' => null, 'company' => 'company_id'],
        ['table' => 'payment_ipc_audits', 'phase' => 'payments', 'record' => 'record_id', 'contract' => 'contract_id', 'company' => 'company_id'],
        ['table' => 'payment_contract_audits', 'phase' => 'payments', 'record' => 'record_id', 'contract' => 'contract_id', 'company' => 'company_id'],
        ['table' => 'payment_variation_order_audits', 'phase' => 'payments', 'record' => 'variation_order_id', 'contract' => 'contract_id', 'company' => 'company_id'],
        // List downloads: each row names its own phase (project for the activity log, payments for a ledger).
        ['table' => 'project_export_audits', 'phase' => null, 'record' => 'record_id', 'contract' => 'contract_id', 'company' => 'company_id'],
    ];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ProjectReadReferenceReader $projects,
        private PermittedProjectAccess $projectAccess,
        private ScopedAccessGrantRepository $grants,
    ) {}

    /**
     * @return array{status:'available',viewerSide:'owner'|'participant',items:list<array<string,mixed>>,nextCursor:string|null}|array{status:'not-found'}|array{status:'invalid-cursor'}
     */
    public function read(User $user, string $projectId, ?string $phase, ?string $before, bool $mineOnly = false): array
    {
        $viewerSide = $this->viewerSide($user, $projectId);
        $account = $this->authority->customerAccountFor($user);
        $project = $this->projects->find($projectId);
        if ($viewerSide === null || $account === null || $project === null) {
            return ['status' => 'not-found'];
        }
        $isOwner = $viewerSide === 'owner';

        $cursor = null;
        if ($before !== null) {
            $cursor = $this->decodeCursor($before);
            if ($cursor === null) {
                return ['status' => 'invalid-cursor'];
            }
        }

        $query = DB::query()
            ->fromSub($this->union($projectId, $phase), 'activity')
            ->leftJoin('customer_accounts as actor', 'actor.id', '=', 'activity.actor_customer_account_id')
            ->leftJoin('companies as company', 'company.id', '=', DB::raw('COALESCE(activity.company_id, actor.company_id)'))
            ->select([
                'activity.id',
                'activity.phase',
                'activity.source',
                'activity.action',
                'activity.record_id',
                'activity.contract_id',
                'activity.occurred_at',
                'actor.label as actor_label',
                'company.id as company_id',
                'company.label as company_label',
            ]);
        $viewerCompany = (string) $account->company_id;
        if ($isOwner) {
            // The owner never sees another company's tender actions (sealed bids, registrations, bidder uploads).
            $query->where(static fn (Builder $q) => $q
                ->where('activity.source', '!=', 'tender_package_audits')
                ->orWhere('company.id', $viewerCompany));
        } else {
            $query->where('company.id', $viewerCompany);
        }
        if ($mineOnly) {
            $query->where('activity.actor_customer_account_id', (string) $account->id);
        }
        if ($cursor !== null) {
            $query->where(static fn (Builder $q) => $q
                ->where('activity.occurred_at', '<', $cursor['at'])
                ->orWhere(static fn (Builder $tie) => $tie
                    ->where('activity.occurred_at', '=', $cursor['at'])
                    ->where('activity.id', '<', $cursor['id'])));
        }
        $rows = $query->orderByDesc('activity.occurred_at')->orderByDesc('activity.id')->limit(self::PAGE_SIZE + 1)->get();

        $items = [];
        foreach ($rows->take(self::PAGE_SIZE) as $row) {
            $items[] = [
                'eventId' => (string) $row->id,
                'phase' => (string) $row->phase,
                'action' => (string) $row->action,
                'occurredAt' => CarbonImmutable::parse((string) $row->occurred_at)->toISOString(),
                'actorLabel' => $row->actor_label === null ? null : (string) $row->actor_label,
                'companyLabel' => $row->company_label === null ? null : (string) $row->company_label,
                'side' => $row->company_id !== null && $row->company_id === $project->ownerCompanyId ? 'owner' : 'other',
                'recordId' => $row->record_id === null ? null : (string) $row->record_id,
                'contractId' => $row->contract_id === null ? null : (string) $row->contract_id,
            ];
        }
        $last = $rows->count() > self::PAGE_SIZE ? $rows->get(self::PAGE_SIZE - 1) : null;

        return [
            'status' => 'available',
            'viewerSide' => $isOwner ? 'owner' : 'participant',
            'items' => $items,
            'nextCursor' => $last === null ? null : $this->encodeCursor((string) $last->occurred_at, (string) $last->id),
        ];
    }

    /**
     * Who may read this project's activity log: anyone with a role on the project, or the owner company's
     * people who may open the project. Null when the caller may not read it.
     *
     * @return 'owner'|'participant'|null
     */
    public function viewerSide(User $user, string $projectId): ?string
    {
        $account = $this->authority->customerAccountFor($user);
        $project = $this->projects->find($projectId);
        if ($account === null || $project === null) {
            return null;
        }
        $isOwner = $project->ownerCompanyId !== null && $account->company_id === $project->ownerCompanyId;
        $hasProjectRole = $this->grants->activeForCustomerAccountAt($account->id, now())
            ->contains(static fn ($grant): bool => $grant->scope_project_id === $projectId);
        if (! $hasProjectRole && ! ($isOwner && $this->projectAccess->allows($user, $project, []))) {
            return null;
        }

        return $isOwner ? 'owner' : 'participant';
    }

    private function union(string $projectId, ?string $phase): Builder
    {
        $union = null;
        foreach (self::SOURCES as $source) {
            if ($phase !== null && $source['phase'] !== null && $source['phase'] !== $phase) {
                continue;
            }
            $select = DB::table($source['table'])
                ->where('project_id', $projectId)
                ->when($source['phase'] === null && $phase !== null, static fn (Builder $q) => $q->where('phase', $phase))
                // Viewer "requested/started" rows always pair with an "opened/completed" row; keep one of each.
                ->where('action', 'not like', '%.requested')
                ->where('action', 'not like', '%.started')
                ->selectRaw(
                    'id, '.($source['phase'] === null ? 'phase' : '?').' as phase, ? as source, action, actor_customer_account_id, '
                    .($source['company'] === null ? 'NULL' : $source['company']).' as company_id, '
                    .$source['record'].' as record_id, '
                    .($source['contract'] === null ? 'NULL' : $source['contract']).' as contract_id, occurred_at',
                    $source['phase'] === null ? [$source['table']] : [$source['phase'], $source['table']],
                );
            $union = $union === null ? $select : $union->unionAll($select);
        }

        // The export table names its own phase, so every filter reads at least one table.
        return $union;
    }

    private function encodeCursor(string $at, string $id): string
    {
        return rtrim(strtr(base64_encode($at.'|'.$id), '+/', '-_'), '=');
    }

    /** @return array{at:string,id:string}|null */
    private function decodeCursor(string $cursor): ?array
    {
        if (strlen($cursor) > 200 || preg_match('/^[A-Za-z0-9_-]+$/', $cursor) !== 1) {
            return null;
        }
        $decoded = base64_decode(strtr($cursor, '-_', '+/'), true);
        if ($decoded === false || preg_match('/^(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d{1,6})?)\|([0-9a-f-]{36})$/', $decoded, $match) !== 1) {
            return null;
        }

        return ['at' => $match[1], 'id' => $match[2]];
    }
}
