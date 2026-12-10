<?php

namespace App\Modules\Projects\Services;

use App\Modules\IdentityAccess\Projects\ProjectReadReference;
use App\Modules\IdentityAccess\Projects\ProjectReadReferenceReader;
use App\Modules\Projects\Repositories\Contracts\ProjectRepository;
use App\Support\RequestLookupMemo;

/** Publishes only the reference fields Identity Access needs after its own grant check. */
final readonly class EloquentProjectReadReferenceReader implements ProjectReadReferenceReader
{
    public function __construct(private ProjectRepository $projects, private RequestLookupMemo $memo) {}

    public function find(string $projectId): ?ProjectReadReference
    {
        // Read-only access checks call this many times per request; see RequestLookupMemo.
        return $this->memo->remember('project-read-reference:'.$projectId, fn (): ?ProjectReadReference => $this->load($projectId));
    }

    private function load(string $projectId): ?ProjectReadReference
    {
        $project = $this->projects->find($projectId);

        if ($project === null) {
            return null;
        }

        return new ProjectReadReference(
            $project->id,
            $project->label,
            $project->record_version,
            $project->owner_company_id,
            $project->status,
            $project->settings_version,
            $project->timezone,
            $project->currency,
            $project->ui_locale,
            $project->country,
        );
    }

    public function findForUpdate(string $projectId): ?ProjectReadReference
    {
        $project = $this->projects->findForUpdate($projectId);

        if ($project === null) {
            return null;
        }

        return new ProjectReadReference(
            $project->id,
            $project->label,
            $project->record_version,
            $project->owner_company_id,
            $project->status,
            $project->settings_version,
            $project->timezone,
            $project->currency,
            $project->ui_locale,
            $project->country,
        );
    }

    /**
     * @param  list<string>  $projectIds
     * @return list<ProjectReadReference>
     */
    public function listAfter(array $projectIds, ?string $projectId, int $limit): array
    {
        return array_map(static fn ($project): ProjectReadReference => new ProjectReadReference(
            $project->id,
            $project->label,
            $project->record_version,
            $project->owner_company_id,
            $project->status,
            $project->settings_version,
            $project->timezone,
            $project->currency,
            $project->ui_locale,
            $project->country,
        ), $this->projects->listAfter($projectIds, $projectId, $limit));
    }
}
