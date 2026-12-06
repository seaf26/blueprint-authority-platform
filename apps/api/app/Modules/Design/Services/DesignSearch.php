<?php

namespace App\Modules\Design\Services;

use App\Models\User;

/**
 * Stitch shared navigation "search across drawings / comments / transmittals" for one project, read-only.
 *
 * Results come from the same reads as the drawing register, comment register and transmittal register, so a person
 * finds only what those screens already show them. Matching is a case-insensitive "contains" on:
 * - drawings: number and title;
 * - comments: drawing number and comment text;
 * - transmittals: issue number, sending and receiving company.
 * Each group returns at most GROUP_LIMIT matches and says whether there were more.
 */
final readonly class DesignSearch
{
    public const MIN_LENGTH = 2;

    public const MAX_LENGTH = 100;

    public const GROUP_LIMIT = 20;

    /** Comments are read 100 at a time; past this many the comment group says it stopped looking. */
    private const COMMENT_PAGES = 20;

    public function __construct(
        private ListProjectDesignDrawings $drawings,
        private ListProjectDesignComments $comments,
        private DesignTransmittalRegister $transmittals,
    ) {}

    /** @return array{status:'available',groups:array<string,array<string,mixed>>}|array{status:'not-found'} */
    public function search(User $user, string $projectId, string $query): array
    {
        $needle = mb_strtolower($query);
        $groups = [
            'drawings' => $this->drawingGroup($user, $projectId, $needle),
            'comments' => $this->commentGroup($user, $projectId, $needle),
            'transmittals' => $this->transmittalGroup($user, $projectId, $needle),
        ];
        if (! $groups['drawings']['available'] && ! $groups['comments']['available'] && ! $groups['transmittals']['available']) {
            return ['status' => 'not-found'];
        }

        return ['status' => 'available', 'groups' => $groups];
    }

    /** @return array{available:bool,items:list<array<string,mixed>>,more:bool,complete:bool} */
    private function drawingGroup(User $user, string $projectId, string $needle): array
    {
        $drawings = $this->drawings->forCurrentUser($user, $projectId);
        if ($drawings === null) {
            return $this->unavailable();
        }
        $matches = array_values(array_filter(
            $drawings,
            fn (array $drawing): bool => $this->contains($needle, $drawing['drawing_number'], $drawing['title']),
        ));

        return $this->group(array_map(static fn (array $drawing): array => [
            'drawingId' => $drawing['id'],
            'drawingNumber' => $drawing['drawing_number'],
            'title' => $drawing['title'],
            'discipline' => $drawing['discipline'],
        ], $matches), true);
    }

    /** @return array{available:bool,items:list<array<string,mixed>>,more:bool,complete:bool} */
    private function commentGroup(User $user, string $projectId, string $needle): array
    {
        $matches = [];
        $cursor = null;
        for ($page = 0; $page < self::COMMENT_PAGES; $page++) {
            $result = $this->comments->forCurrentUser($user, $projectId, 100, $cursor);
            if ($result['status'] !== 'available') {
                return $page === 0 ? $this->unavailable() : $this->group($matches, false);
            }
            /** @var array{data:array{comments:list<array<string,mixed>>},page:array{nextCursor:string|null}} $body */
            $body = $result['body'];
            foreach ($body['data']['comments'] as $comment) {
                if ($this->contains($needle, (string) $comment['drawingNumber'], (string) $comment['text'])) {
                    $matches[] = [
                        'commentId' => $comment['id'],
                        'drawingId' => $comment['drawingId'],
                        'drawingNumber' => $comment['drawingNumber'],
                        'discipline' => $comment['discipline'],
                        'classification' => $comment['classification'],
                        'state' => $comment['state'],
                        'text' => $comment['text'],
                    ];
                }
            }
            $cursor = $body['page']['nextCursor'];
            if ($cursor === null) {
                return $this->group($matches, true);
            }
        }

        return $this->group($matches, false);
    }

    /** @return array{available:bool,items:list<array<string,mixed>>,more:bool,complete:bool} */
    private function transmittalGroup(User $user, string $projectId, string $needle): array
    {
        $register = $this->transmittals->list($user, $projectId);
        if ($register['status'] !== 'available') {
            return $this->unavailable();
        }
        $matches = array_values(array_filter(
            $register['items'],
            fn (array $item): bool => $this->contains($needle, (string) ($item['issueNumber'] ?? ''), (string) $item['consultantLabel'], (string) $item['recipientLabel']),
        ));

        return $this->group(array_map(static fn (array $item): array => [
            'transmittalId' => $item['transmittalId'],
            'issueNumber' => $item['issueNumber'],
            'stage' => $item['stage'],
            'consultantLabel' => $item['consultantLabel'],
            'recipientLabel' => $item['recipientLabel'],
            'disciplines' => $item['disciplines'],
        ], $matches), ! $register['truncated']);
    }

    private function contains(string $needle, string ...$values): bool
    {
        foreach ($values as $value) {
            if ($value !== '' && str_contains(mb_strtolower($value), $needle)) {
                return true;
            }
        }

        return false;
    }

    /**
     * @param  list<array<string,mixed>>  $matches
     * @return array{available:bool,items:list<array<string,mixed>>,more:bool,complete:bool}
     */
    private function group(array $matches, bool $complete): array
    {
        return [
            'available' => true,
            'items' => array_slice($matches, 0, self::GROUP_LIMIT),
            'more' => count($matches) > self::GROUP_LIMIT,
            'complete' => $complete,
        ];
    }

    /** @return array{available:bool,items:list<array<string,mixed>>,more:bool,complete:bool} */
    private function unavailable(): array
    {
        return ['available' => false, 'items' => [], 'more' => false, 'complete' => true];
    }
}
