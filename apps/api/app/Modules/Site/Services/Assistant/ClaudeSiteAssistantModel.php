<?php

namespace App\Modules\Site\Services\Assistant;

use Anthropic\Client;
use Anthropic\Core\Exceptions\APIException;
use Throwable;

/** Claude API implementation of the Site Assistant boundary (spec 301). */
final class ClaudeSiteAssistantModel implements SiteAssistantModel
{
    public function isConfigured(): bool
    {
        $key = config('services.site_assistant.api_key');

        return config('services.site_assistant.enabled') === true && is_string($key) && $key !== '';
    }

    public function modelName(): string
    {
        return (string) config('services.site_assistant.model');
    }

    public function complete(string $system, array $messages, array $schema): array
    {
        if (! $this->isConfigured()) {
            throw new SiteAssistantUnavailable('The Site Assistant is not configured.');
        }

        $thinking = $this->thinking();

        try {
            $client = new Client(apiKey: (string) config('services.site_assistant.api_key'));
            $message = $client->beta->messages->create(
                ...($thinking === null ? [] : ['thinking' => $thinking]),
                maxTokens: 4000,
                messages: $messages,
                model: $this->modelName(),
                // The system prompt and the contract's option list stay the same across a conversation, so cache them.
                system: [['type' => 'text', 'text' => $system, 'cacheControl' => ['type' => 'ephemeral']]],
                outputConfig: [
                    'effort' => (string) config('services.site_assistant.effort', 'medium'),
                    'format' => ['type' => 'json_schema', 'schema' => $schema],
                ],
                // If the model declines for policy reasons, let the API retry on its default substitute model.
                fallbacks: 'default',
                betas: ['server-side-fallback-2026-07-01'],
                requestOptions: ['timeout' => 60, 'maxRetries' => 1],
            );
        } catch (APIException $exception) {
            throw new SiteAssistantUnavailable('The Claude API request failed.', 0, $exception);
        } catch (Throwable $exception) {
            throw new SiteAssistantUnavailable('The Claude API could not be reached.', 0, $exception);
        }

        $usage = [
            'inputTokens' => (int) $message->usage->inputTokens + (int) ($message->usage->cacheCreationInputTokens ?? 0),
            'outputTokens' => (int) $message->usage->outputTokens,
            'cacheReadTokens' => (int) ($message->usage->cacheReadInputTokens ?? 0),
        ];

        if ($message->stopReason === 'refusal') {
            return ['outcome' => 'refused', 'output' => null, ...$usage];
        }

        $text = null;
        foreach ($message->content as $block) {
            if ($block->type === 'text') {
                $text = $block->text;
                break;
            }
        }
        $decoded = is_string($text) && $message->stopReason !== 'max_tokens' ? json_decode($text, true) : null;
        if (! is_array($decoded)) {
            throw new SiteAssistantUnavailable('The Claude API returned no usable draft.');
        }

        return ['outcome' => 'answered', 'output' => $decoded, ...$usage];
    }

    /**
     * Thinking makes answers slower. SITE_ASSISTANT_THINKING=off turns it off where the model allows it:
     * Sonnet 5.5 takes "between_tools", most others take "disabled", and Opus 5.5 cannot turn it off.
     *
     * @return array{type: string}|null
     */
    private function thinking(): ?array
    {
        if (config('services.site_assistant.thinking') !== 'off') {
            return null;
        }

        $model = $this->modelName();
        if (str_starts_with($model, 'claude-opus-5-5')) {
            return null;
        }

        return str_starts_with($model, 'claude-sonnet-5-5') ? ['type' => 'between_tools'] : ['type' => 'disabled'];
    }
}
