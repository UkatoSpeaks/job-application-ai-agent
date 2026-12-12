import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { getErrorMessage, parseSSE, SERVER_UNREACHABLE_MESSAGE, streamJobAgentPipeline, uploadResume } from './api';

describe('getErrorMessage', () => {
  it('returns the message from an Error instance', () => {
    expect(getErrorMessage(new Error('boom'), 'fallback')).toBe('boom');
  });

  it('returns the fallback for a non-Error thrown value', () => {
    expect(getErrorMessage('just a string', 'fallback')).toBe('fallback');
  });

  it('returns the fallback for an Error with an empty message', () => {
    expect(getErrorMessage(new Error(''), 'fallback')).toBe('fallback');
  });

  it.each(['Failed to fetch', 'NetworkError when attempting to fetch resource.', 'Load failed', 'fetch failed'])(
    'maps the fetch network error "%s" to the server-unreachable message',
    (message) => {
      expect(getErrorMessage(new TypeError(message), 'fallback')).toBe(SERVER_UNREACHABLE_MESSAGE);
    }
  );

  it('keeps other TypeErrors and server messages as they are', () => {
    expect(getErrorMessage(new TypeError("Cannot read properties of undefined (reading 'x')"), 'fallback')).toBe(
      "Cannot read properties of undefined (reading 'x')"
    );
    expect(getErrorMessage(new Error('Please upload a PDF file.'), 'fallback')).toBe('Please upload a PDF file.');
  });

  it('returns the fallback for null/undefined', () => {
    expect(getErrorMessage(null, 'fallback')).toBe('fallback');
    expect(getErrorMessage(undefined, 'fallback')).toBe('fallback');
  });
});

describe('uploadResume response normalization', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    global.fetch = vi.fn();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('normalizes a backend resume payload with dict-shaped skills and alternate field names', async () => {
    const backendPayload = {
      filename: 'resume.pdf',
      extracted_text: 'raw text',
      parsed_resume: {
        name: 'Jane Doe',
        email: 'jane@example.com',
        skills: { languages: ['Python', 'TypeScript'], tools: ['Git'] },
        experience: [
          {
            role: 'Software Engineer',
            company: 'Acme Corp',
            duration: '2021-2023',
            bullet_points: ['Built things', 'Shipped things'],
          },
        ],
        education: [{ degree: 'BSc CS', institution: 'State University', duration: '2021' }],
        projects: [{ title: 'Project X', description: ['Did a thing', 'Did another thing'], tech_stack: ['React'] }],
        certifications: [{ title: 'AWS Certified' }, 'Scrum Master'],
      },
      score: { overall: 82, breakdown: { skills: 90, experience: 75 } },
      validation: {
        valid: true,
        errors: [],
        warnings: [{ message: 'Consider adding more metrics' }],
        info: [{ message: 'Looks good overall' }],
      },
      analysis: {
        strengths: ['Strong technical skills'],
        weaknesses: ['Limited leadership experience'],
        recommendations: ['Add quantifiable achievements'],
      },
    };

    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => backendPayload,
    });

    const file = new File(['dummy'], 'resume.pdf', { type: 'application/pdf' });
    const result = await uploadResume(file);

    expect(result.parsed_resume.contact_info.name).toBe('Jane Doe');
    expect(result.parsed_resume.skills).toEqual(['Python', 'TypeScript', 'Git']);
    expect(result.parsed_resume.work_experience[0]).toMatchObject({
      job_title: 'Software Engineer',
      company: 'Acme Corp',
      start_date: '2021-2023',
      responsibilities: ['Built things', 'Shipped things'],
    });
    expect(result.parsed_resume.projects[0]).toMatchObject({
      title: 'Project X',
      description: 'Did a thing Did another thing',
      technologies: ['React'],
    });
    expect(result.parsed_resume.certifications).toEqual(['AWS Certified', 'Scrum Master']);
    expect(result.score.total_score).toBe(82);
    expect(result.validation.issues).toEqual(['Consider adding more metrics']);
    expect(result.validation.suggestions).toEqual(['Looks good overall']);
  });

  it('throws with the backend detail message when the request fails', async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      json: async () => ({ detail: 'Unsupported file type' }),
    });

    const file = new File(['dummy'], 'resume.txt', { type: 'text/plain' });
    await expect(uploadResume(file)).rejects.toThrow('Unsupported file type');
  });
});

describe('parseSSE', () => {
  it('keeps an event split across chunks until it is complete', () => {
    const first = parseSSE('event: trace\ndata: {"node":"pa');
    expect(first.messages).toEqual([]);

    const second = parseSSE(first.rest + 'rse_resume"}\n\n');
    expect(second.messages).toEqual([{ event: 'trace', data: '{"node":"parse_resume"}' }]);
    expect(second.rest).toBe('');
  });

  it('parses several events in one chunk and keeps the partial tail', () => {
    const { messages, rest } = parseSSE('event: trace\ndata: 1\n\nevent: result\ndata: 2\n\nevent: tr');
    expect(messages).toEqual([
      { event: 'trace', data: '1' },
      { event: 'result', data: '2' },
    ]);
    expect(rest).toBe('event: tr');
  });

  it('ignores ping comments', () => {
    const { messages } = parseSSE(': ping\n\nevent: trace\ndata: 1\n\n: ping\n\n');
    expect(messages).toEqual([{ event: 'trace', data: '1' }]);
  });

  it('parses a final event without a trailing blank line at end of stream', () => {
    expect(parseSSE('event: result\ndata: {}').messages).toEqual([]);
    expect(parseSSE('event: result\ndata: {}', true).messages).toEqual([{ event: 'result', data: '{}' }]);
  });

  it('handles CRLF line endings', () => {
    expect(parseSSE('event: trace\r\ndata: 1\r\n\r\n').messages).toEqual([{ event: 'trace', data: '1' }]);
  });
});

describe('streamJobAgentPipeline', () => {
  const originalFetch = global.fetch;
  const file = new File(['%PDF'], 'resume.pdf', { type: 'application/pdf' });

  const streamOf = (...chunks: string[]) =>
    new ReadableStream<Uint8Array>({
      start(controller) {
        chunks.forEach((chunk) => controller.enqueue(new TextEncoder().encode(chunk)));
        controller.close();
      },
    });

  beforeEach(() => {
    vi.stubGlobal('localStorage', { getItem: () => null });
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.unstubAllGlobals();
  });

  it('shows the server-unreachable message when the stream and the fallback both fail to connect', async () => {
    global.fetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));

    const err = await streamJobAgentPipeline(file, 'https://jobs.example.com/1', vi.fn()).catch((e) => e);
    expect(global.fetch).toHaveBeenCalledTimes(2);
    expect(getErrorMessage(err, 'fallback')).toBe(SERVER_UNREACHABLE_MESSAGE);
  });

  it('reports trace events and resolves with the result', async () => {
    global.fetch = vi.fn().mockResolvedValue(
      new Response(
        streamOf(
          'event: trace\ndata: {"node":"parse_resume","status":"started"}\n\n: ping\n\nevent: tr',
          'ace\ndata: {"node":"parse_resume","status":"done"}\n\nevent: result\ndata: {"success":true}'
        ),
        { status: 200 }
      )
    );
    const onEvent = vi.fn();

    await expect(streamJobAgentPipeline(file, 'https://jobs.example.com/1', onEvent)).resolves.toEqual({ success: true });
    expect(onEvent.mock.calls.map(([e]) => e.status)).toEqual(['started', 'done']);
  });

  it('throws the message from an error event', async () => {
    global.fetch = vi.fn().mockResolvedValue(
      new Response(streamOf('event: error\ndata: {"message":"Job page is empty","status":400}\n\n'), { status: 200 })
    );
    await expect(streamJobAgentPipeline(file, 'https://jobs.example.com/1', vi.fn())).rejects.toThrow('Job page is empty');
  });

  it('throws a 400 validation error without falling back', async () => {
    global.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ detail: 'Invalid job URL.' }), { status: 400 })
    );
    await expect(streamJobAgentPipeline(file, 'https://jobs.example.com/1', vi.fn())).rejects.toThrow('Invalid job URL.');
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('falls back to /analyze when the stream endpoint is missing or the request fails', async () => {
    for (const first of [
      () => Promise.resolve(new Response('Not Found', { status: 404 })),
      () => Promise.reject(new TypeError('Failed to fetch')),
    ]) {
      global.fetch = vi
        .fn()
        .mockImplementationOnce(first)
        .mockResolvedValueOnce(new Response(JSON.stringify({ success: true }), { status: 200 }));

      await expect(streamJobAgentPipeline(file, 'https://jobs.example.com/1', vi.fn())).resolves.toEqual({ success: true });
      expect(vi.mocked(global.fetch).mock.calls[1][0]).toMatch(/\/job-agent\/analyze$/);
    }
  });
});
