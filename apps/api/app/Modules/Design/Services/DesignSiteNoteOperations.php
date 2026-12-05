<?php

namespace App\Modules\Design\Services;

use App\Modules\Design\Repositories\Contracts\DesignDrawingRepository;
use App\Modules\Design\Repositories\Contracts\DesignDrawingRevisionRepository;
use App\Modules\Design\Repositories\Contracts\DesignSiteNoteRepository;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * The note operations themselves, with no authorization (spec 300 phase 2). Design's own service and the
 * Site module's field-drawing service each authorize their caller first and then call this published
 * service, so no other module writes Design's tables. Callers must pass an already-authorized actor.
 */
final readonly class DesignSiteNoteOperations
{
    public const CATEGORIES = ['coordination', 'tolerance', 'sequence', 'safety', 'missing-information', 'other'];

    public function __construct(
        private DesignDrawingRepository $drawings,
        private DesignDrawingRevisionRepository $revisions,
        private DesignSiteNoteRepository $notes,
    ) {}

    /** The drawing's discipline when the revision exists on that drawing and project, otherwise null. */
    public function disciplineOf(string $projectId, string $drawingId, string $revisionId): ?string
    {
        $drawing = $this->drawings->findForProject($projectId, $drawingId);
        $revision = $this->revisions->findForDrawing($projectId, $drawingId, $revisionId);
        if ($drawing === null || $revision === null || $revision->discipline !== $drawing->discipline) {
            return null;
        }

        return (string) $drawing->discipline;
    }

    /** @return list<array<string, mixed>> */
    public function list(string $projectId, string $revisionId): array
    {
        return array_map($this->present(...), $this->notes->listForRevision($projectId, $revisionId));
    }

    /**
     * @param  array{command_id: string, category: string, title: string, body: string, anchor: array{x: float, y: float, z: float}|null}  $input
     * @param  array<string, string>  $auditContext  Extra audit facts, for example the contract the call came through.
     * @return array{status: 'created'|'replayed'|'conflict', note?: array<string, mixed>}
     */
    public function create(CustomerAccount $actor, string $projectId, string $drawingId, string $revisionId, array $input, array $auditContext = []): array
    {
        $existing = $this->notes->findByCommand($projectId, $input['command_id']);
        if ($existing !== null) {
            $same = $existing->revision_id === $revisionId
                && $existing->created_by_customer_account_id === $actor->id
                && $existing->category === $input['category']
                && $existing->title === $input['title']
                && $existing->body === $input['body']
                && $this->anchorOf($existing) == $input['anchor'];

            return $same ? ['status' => 'replayed', 'note' => $this->present($existing)] : ['status' => 'conflict'];
        }

        $id = (string) Str::uuid();
        DB::transaction(function () use ($id, $actor, $projectId, $drawingId, $revisionId, $input, $auditContext): void {
            $this->notes->insert([
                'id' => $id,
                'project_id' => $projectId,
                'drawing_id' => $drawingId,
                'revision_id' => $revisionId,
                'command_id' => $input['command_id'],
                'category' => $input['category'],
                'title' => $input['title'],
                'body' => $input['body'],
                'anchor' => $input['anchor'] === null ? null : json_encode($input['anchor'], JSON_THROW_ON_ERROR),
                'created_by_customer_account_id' => $actor->id,
                'company_id' => $actor->company_id,
            ]);
            $this->audit('design.site-note.created', $actor, $projectId, $drawingId, $revisionId, $id, $auditContext);
        });

        return ['status' => 'created', 'note' => $this->present($this->notes->find($projectId, $revisionId, $id))];
    }

    /**
     * @param  array<string, string>  $auditContext
     * @return array{status: 'withdrawn'|'replayed'|'not-found', note?: array<string, mixed>}
     */
    public function withdraw(CustomerAccount $actor, string $projectId, string $drawingId, string $revisionId, string $noteId, string $reason, array $auditContext = []): array
    {
        $note = $this->notes->find($projectId, $revisionId, $noteId);
        if ($note === null) {
            return ['status' => 'not-found'];
        }
        if ($note->status === 'withdrawn') {
            return ['status' => 'replayed', 'note' => $this->present($note)];
        }

        $changed = DB::transaction(function () use ($noteId, $reason, $actor, $projectId, $drawingId, $revisionId, $auditContext): bool {
            $changed = $this->notes->withdraw($noteId, $actor->id, $reason);
            if ($changed) {
                $this->audit('design.site-note.withdrawn', $actor, $projectId, $drawingId, $revisionId, $noteId, $auditContext);
            }

            return $changed;
        });

        return ['status' => $changed ? 'withdrawn' : 'replayed', 'note' => $this->present($this->notes->find($projectId, $revisionId, $noteId))];
    }

    /** @return array{x: float, y: float, z: float}|null */
    private function anchorOf(object $row): ?array
    {
        if ($row->anchor === null) {
            return null;
        }
        $decoded = json_decode((string) $row->anchor, true, 512, JSON_THROW_ON_ERROR);

        return ['x' => (float) $decoded['x'], 'y' => (float) $decoded['y'], 'z' => (float) $decoded['z']];
    }

    /** @return array<string, mixed> */
    public function present(object $row): array
    {
        return [
            'note_id' => $row->id,
            'revision_id' => $row->revision_id,
            'category' => $row->category,
            'title' => $row->title,
            'body' => $row->body,
            'anchor' => $this->anchorOf($row),
            'status' => $row->status,
            'created_by_customer_account_id' => $row->created_by_customer_account_id,
            'created_at' => CarbonImmutable::parse((string) $row->created_at)->toIso8601String(),
            'withdrawn_at' => $row->withdrawn_at === null ? null : CarbonImmutable::parse((string) $row->withdrawn_at)->toIso8601String(),
            'withdraw_reason' => $row->withdraw_reason,
            'record_version' => (int) $row->record_version,
        ];
    }

    /** @param array<string, string> $auditContext */
    private function audit(string $action, CustomerAccount $actor, string $projectId, string $drawingId, string $revisionId, string $noteId, array $auditContext): void
    {
        $this->revisions->recordEvidenceDeliveryAudit([
            'id' => (string) Str::uuid(),
            'action' => $action,
            'actor_customer_account_id' => $actor->id,
            'company_id' => $actor->company_id,
            'project_id' => $projectId,
            'record_id' => $revisionId,
            'metadata' => ['drawingId' => $drawingId, 'revisionId' => $revisionId, 'noteId' => $noteId] + $auditContext,
            'occurred_at' => now(),
        ]);
    }
}
