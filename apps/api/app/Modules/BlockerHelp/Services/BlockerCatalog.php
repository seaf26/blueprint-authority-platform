<?php

namespace App\Modules\BlockerHelp\Services;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Owner decision 2026-12-17: every blocked action says why, who can fix it and where. The page sends only a blocker
 * kind and the id of the record it is about; everything else (does the record belong to this project, its label,
 * the link to the fix, who may fix it) is worked out here from the database, never taken from the page.
 */
final class BlockerCatalog
{
    /**
     * kind => subject type, roles that can fix it, and where the fix is.
     * "author", "reviewers" and "comment" add the exact people on the record ahead of the role holders.
     */
    private const KINDS = [
        'design.revision-awaiting-ceo' => ['subject' => 'revision', 'roles' => ['owner-ceo'], 'path' => 'revision'],
        'design.revision-not-submitted' => ['subject' => 'revision', 'people' => 'author', 'roles' => ['consultant-discipline-engineer'], 'path' => 'revision'],
        'design.revision-rejected' => ['subject' => 'revision', 'people' => 'author', 'roles' => ['consultant-discipline-engineer'], 'path' => 'revision'],
        'design.revision-in-review' => ['subject' => 'revision', 'people' => 'reviewers', 'roles' => ['owner-technical-reviewer', 'owner-technical-evaluator'], 'path' => 'revision'],
        'design.revision-not-sent' => ['subject' => 'revision', 'roles' => ['consultant-document-controller'], 'path' => 'transmittals'],
        'design.transmittal-not-received' => ['subject' => 'project', 'roles' => ['owner-document-controller'], 'path' => 'review'],
        'design.major-comment-open' => ['subject' => 'comment', 'people' => 'comment', 'roles' => ['consultant-discipline-engineer'], 'path' => 'comment'],
        'design.concept-gate-unconfigured' => ['subject' => 'project', 'roles' => ['consultant-project-director'], 'path' => 'concept-gate'],
        'design.concept-approval-required' => ['subject' => 'project', 'roles' => ['consultant-project-director'], 'path' => 'concept'],
        'design.package-not-frozen' => ['subject' => 'project', 'roles' => ['consultant-project-director'], 'path' => 'design'],
        'tender.package-incomplete' => ['subject' => 'project', 'roles' => ['owner-procurement-manager', 'owner-project-manager'], 'path' => 'tender-new'],
        'tender.committee-missing' => ['subject' => 'tender', 'roles' => ['owner-procurement-manager', 'owner-project-manager'], 'path' => 'tender-configure'],
        'tender.attendance-missing' => ['subject' => 'tender', 'roles' => ['owner-tender-committee-chair', 'owner-tender-committee-member'], 'path' => 'tender-opening'],
        'tender.award-not-approved' => ['subject' => 'tender', 'roles' => ['owner-ceo'], 'path' => 'tender-award'],
        'contract.draft-incomplete' => ['subject' => 'contract', 'roles' => ['owner-procurement-manager'], 'path' => 'contract-draft'],
        // Only the owner procurement manager or owner administrator may set the times (ConfigureDraftContractSiteInspectionSla).
        'contract.inspection-sla-missing' => ['subject' => 'contract', 'roles' => ['owner-procurement-manager', 'owner-administrator'], 'path' => 'contract-draft'],
        'contract.handover-not-signed' => ['subject' => 'contract', 'roles' => ['owner-project-manager', 'execution-resident-engineer'], 'path' => 'handover'],
        'payments.ipc-waiting-re' => ['subject' => 'contract', 'roles' => ['execution-resident-engineer'], 'path' => 'payments'],
        'payments.ipc-waiting-qs' => ['subject' => 'contract', 'roles' => ['execution-quantity-surveyor'], 'path' => 'payments'],
        'payments.ipc-waiting-owner' => ['subject' => 'contract', 'roles' => ['owner-finance', 'owner-project-manager'], 'path' => 'payments'],
        'site.inspection-needs-re' => ['subject' => 'contract', 'roles' => ['execution-resident-engineer'], 'path' => 'site'],
        'site.inspection-needs-contractor' => ['subject' => 'contract', 'roles' => ['contractor-site-manager', 'contractor-site-engineer'], 'path' => 'site'],
        'site.ncr-needs-contractor' => ['subject' => 'contract', 'roles' => ['contractor-site-manager', 'contractor-director'], 'path' => 'site'],
        'site.ncr-needs-re' => ['subject' => 'contract', 'roles' => ['execution-resident-engineer'], 'path' => 'site'],
    ];

    public function knows(string $kind): bool
    {
        return isset(self::KINDS[$kind]);
    }

    /**
     * @return array{kind:string,key:string,label:string,targetPath:string,contractId:?string,roles:list<string>,people:list<string>}|null
     */
    public function resolve(string $projectId, string $kind, ?string $subjectId): ?array
    {
        $spec = self::KINDS[$kind] ?? null;
        if ($spec === null || ! Str::isUuid($projectId)) {
            return null;
        }
        $project = '/dashboard/projects/'.$projectId;
        $subject = $this->subject($spec['subject'], $projectId, $subjectId);
        if ($subject === null) {
            return null;
        }
        $path = match ($spec['path']) {
            'revision' => $project.'/design/drawings/'.$subject['drawingId'].'/revisions#revision-'.$subject['id'],
            'transmittals' => $project.'/design/transmittals',
            'review' => $project.'/design/review#receive',
            'comment' => $project.'/design/comments/'.$subject['id'],
            'concept-gate' => $project.'/design#concept-gate',
            'concept' => $project.'/design#design-concept-approvals',
            'design' => $project.'/design',
            'tender-new' => $project.'/tenders/new',
            'tender-configure' => '/dashboard/tenders/'.$subject['id'].'/opening#opening-configuration',
            'tender-opening' => '/dashboard/tenders/'.$subject['id'].'/opening#opening-check-in',
            'tender-award' => '/dashboard/tenders/'.$subject['id'].'/award-report',
            'contract-draft' => $project.'/contracts/'.$subject['id'].'/draft',
            'handover' => $project.'/contracts/'.$subject['id'].'/handover',
            'payments' => $project.'/contracts/'.$subject['id'].'/payments',
            'site' => '/dashboard/site?projectId='.$projectId.'&contractId='.$subject['id'],
            default => $project,
        };

        return [
            'kind' => $kind,
            'key' => $kind.':'.($subject['id'] ?? $projectId),
            'label' => $subject['label'],
            'targetPath' => $path,
            'contractId' => $spec['subject'] === 'contract' ? $subject['id'] : null,
            'roles' => $spec['roles'],
            'people' => $this->people($spec['people'] ?? null, $subject),
        ];
    }

    /** @return array{id:string,label:string,drawingId?:string,revisionId?:string,recordedBy?:?string,reviewer?:?string,engineer?:?string,author?:?string}|null */
    private function subject(string $type, string $projectId, ?string $subjectId): ?array
    {
        if ($type === 'project') {
            $label = DB::table('projects')->where('id', $projectId)->value('label');

            return $label === null ? null : ['id' => $projectId, 'label' => (string) $label];
        }
        if ($subjectId === null || ! Str::isUuid($subjectId)) {
            return null;
        }
        if ($type === 'revision') {
            $columns = ['r.id', 'r.drawing_id', 'r.revision_code', 'r.recorded_by_customer_account_id', 'd.drawing_number'];
            $query = fn () => DB::table('design_drawing_revisions as r')->join('design_drawings as d', 'd.id', '=', 'r.drawing_id')
                ->where('r.project_id', $projectId);
            // A revision id, or a drawing id when the page only knows the drawing (then its newest revision).
            $row = $query()->where('r.id', $subjectId)->first($columns)
                ?? $query()->where('r.drawing_id', $subjectId)->orderByDesc('r.business_revision')->orderByDesc('r.created_at')->first($columns);

            return $row === null ? null : [
                'id' => (string) $row->id, 'drawingId' => (string) $row->drawing_id,
                'label' => $row->drawing_number.' '.$row->revision_code, 'recordedBy' => $row->recorded_by_customer_account_id,
            ];
        }
        if ($type === 'comment') {
            $row = DB::table('design_comments as c')->join('design_drawings as d', 'd.id', '=', 'c.drawing_id')
                ->where('c.id', $subjectId)->where('c.project_id', $projectId)
                ->first(['c.id', 'c.author_customer_account_id', 'c.assigned_reviewer_customer_account_id', 'c.assigned_engineer_customer_account_id', 'd.drawing_number']);

            return $row === null ? null : [
                'id' => (string) $row->id, 'label' => (string) $row->drawing_number,
                'author' => $row->author_customer_account_id, 'reviewer' => $row->assigned_reviewer_customer_account_id,
                'engineer' => $row->assigned_engineer_customer_account_id,
            ];
        }
        if ($type === 'tender') {
            $row = DB::table('tender_packages')->where('id', $subjectId)->where('project_id', $projectId)->first(['id', 'package_number']);

            return $row === null ? null : ['id' => (string) $row->id, 'label' => (string) $row->package_number];
        }
        if ($type === 'contract') {
            $exists = DB::table('contracts')->where('id', $subjectId)->where('project_id', $projectId)->exists();
            $label = DB::table('projects')->where('id', $projectId)->value('label');

            return $exists ? ['id' => $subjectId, 'label' => (string) $label] : null;
        }

        return null;
    }

    /** @return list<string> */
    private function people(?string $rule, array $subject): array
    {
        $ids = match ($rule) {
            'author' => [$subject['recordedBy'] ?? null],
            // The engineer answers a comment; its author or reviewer closes it.
            'comment' => [$subject['engineer'] ?? null, $subject['reviewer'] ?? null, $subject['author'] ?? null],
            'reviewers' => DB::table('design_transmittal_review_assignments as a')
                ->join('design_transmittals as t', 't.id', '=', 'a.transmittal_id')
                ->where('t.included_revision_snapshot', 'like', '%'.$subject['id'].'%')
                ->pluck('a.reviewer_customer_account_id')->all(),
            default => [],
        };

        return array_values(array_unique(array_filter(array_map(static fn ($id) => $id === null ? null : (string) $id, $ids))));
    }
}
