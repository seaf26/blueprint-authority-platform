<?php

namespace App\Modules\Design\Repositories\Contracts;

interface DesignSiteNoteRepository
{
    /** @return list<object> Oldest first, including withdrawn notes so history stays visible. */
    public function listForRevision(string $projectId, string $revisionId): array;

    public function find(string $projectId, string $revisionId, string $noteId): ?object;

    public function findByCommand(string $projectId, string $commandId): ?object;

    /** @param array<string, mixed> $row */
    public function insert(array $row): void;

    /** Returns false when the note was already withdrawn, so a double click changes nothing. */
    public function withdraw(string $noteId, string $accountId, string $reason): bool;
}
