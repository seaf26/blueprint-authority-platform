<?php

namespace App\Modules\Site\Services\Assistant;

/**
 * Narrow boundary to the language model behind the Site Assistant (spec 301). Implementations keep the API key
 * on the server, never log prompts, photos or keys, and never take an action: they only return a draft.
 */
interface SiteAssistantModel
{
    /** True only when the assistant is explicitly enabled and a key is present. */
    public function isConfigured(): bool;

    /** Model id recorded with each use. */
    public function modelName(): string;

    /**
     * @param  list<array{role:'user'|'assistant',content:string|list<array<string,mixed>>}>  $messages
     * @param  array<string,mixed>  $schema  JSON schema the reply must match
     * @return array{outcome:'answered'|'refused',output:array<string,mixed>|null,inputTokens:int,outputTokens:int,cacheReadTokens:int}
     *
     * @throws SiteAssistantUnavailable
     */
    public function complete(string $system, array $messages, array $schema): array;
}
