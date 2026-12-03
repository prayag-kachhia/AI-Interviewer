import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { Dashboard } from './Dashboard';
import { getLatestResume, getSessions, uploadResume } from '../../lib/api';

const mockNavigate = vi.fn();
let mockUser: { id: string; name?: string } | null = { id: 'u1', name: 'Alex Johnson' };

vi.mock('react-router', async () => {
  const actual = await vi.importActual<typeof import('react-router')>('react-router');
  return { ...actual, useNavigate: () => mockNavigate };
});

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ user: mockUser }),
}));

vi.mock('../../lib/api', () => ({
  uploadResume: vi.fn(),
  getLatestResume: vi.fn(),
  getSessions: vi.fn(),
}));

function pdf(name = 'resume.pdf', size = 1024) {
  const file = new File(['%PDF-1.4'], name, { type: 'application/pdf' });
  Object.defineProperty(file, 'size', { value: size });
  return file;
}

async function renderDashboard() {
  const view = render(
    <MemoryRouter>
      <Dashboard />
    </MemoryRouter>,
  );
  await act(async () => {});
  return view;
}

const fileInput = () => screen.getByLabelText('Upload PDF resume');
const dropZone = () => screen.getByRole('button', { name: 'Choose a PDF resume' });
const analyze = () => screen.getByRole('button', { name: /analyze resume/i });

async function chooseFile(file: File) {
  await act(async () => {
    fireEvent.change(fileInput(), { target: { files: [file] } });
  });
}

describe('Dashboard (coverage)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mockNavigate.mockReset();
    mockUser = { id: 'u1', name: 'Alex Johnson' };
    vi.mocked(getLatestResume).mockReset().mockResolvedValue({ success: false } as never);
    vi.mocked(getSessions).mockReset().mockResolvedValue({ success: true, data: [] } as never);
    vi.mocked(uploadResume).mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('greets a user without a name as Candidate and tolerates a missing session list', async () => {
    mockUser = { id: 'u1' };
    vi.mocked(getSessions).mockResolvedValue({ success: true } as never);
    await renderDashboard();
    expect(screen.getByRole('heading', { name: /good to see you, candidate/i })).toBeInTheDocument();
    expect(screen.getByTestId('achievements-unlocked-count')).toHaveTextContent('0 of 4 Unlocked');
    expect(screen.getByText('Awaiting Resume')).toBeInTheDocument();
  });

  it('shows an AI-analysed profile on file and opens it', async () => {
    vi.mocked(getLatestResume).mockResolvedValue({ success: true, data: { source: 'ai' } } as never);
    await renderDashboard();
    expect(screen.getByText('On file')).toBeInTheDocument();
    expect(screen.getByText('AI')).toBeInTheDocument();
    expect(screen.getByText('Analyzed with AI')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /view profile/i }));
    expect(mockNavigate).toHaveBeenCalledWith('/profile');
  });

  it('warns when the saved resume used the basic parser', async () => {
    vi.mocked(getLatestResume).mockResolvedValue({ success: true, data: { source: 'heuristic' } } as never);
    await renderDashboard();
    expect(screen.getByText('Basic parse')).toBeInTheDocument();
    expect(screen.getByText('AI analysis unavailable')).toBeInTheDocument();
    expect(screen.getByText('Analyzed (Basic Parse)')).toBeInTheDocument();
  });

  it('shows a ready profile when the saved resume has no source', async () => {
    vi.mocked(getLatestResume).mockResolvedValue({ success: true, data: {} } as never);
    await renderDashboard();
    expect(screen.getByText('Analyzed & Ready')).toBeInTheDocument();
  });

  it('treats a failed profile lookup as no profile yet', async () => {
    vi.mocked(getLatestResume).mockRejectedValue(new Error('404'));
    await renderDashboard();
    expect(screen.getByText('Not uploaded')).toBeInTheDocument();
    expect(screen.getByText('Not generated yet')).toBeInTheDocument();
  });

  it('ignores session results that arrive after unmounting', async () => {
    let resolve: (value: unknown) => void = () => {};
    vi.mocked(getSessions).mockReturnValue(new Promise((r) => (resolve = r)) as never);
    const view = await renderDashboard();
    view.unmount();
    await act(async () => resolve({ success: true, data: [] }));
    expect(screen.queryByTestId('achievements-unlocked-count')).not.toBeInTheDocument();
  });

  it('ignores a session error that arrives after unmounting', async () => {
    let reject: (reason: unknown) => void = () => {};
    vi.mocked(getSessions).mockReturnValue(new Promise((_r, j) => (reject = j)) as never);
    const view = await renderDashboard();
    view.unmount();
    await act(async () => reject(new Error('late')));
    expect(screen.queryByText('Unable to load achievements at this time.')).not.toBeInTheDocument();
  });

  it('rejects files that are not PDFs or are larger than 5 MB', async () => {
    await renderDashboard();
    await chooseFile(new File(['hi'], 'notes.txt', { type: 'text/plain' }));
    expect(screen.getByText('Please select a PDF file.')).toBeInTheDocument();
    expect(analyze()).toBeDisabled();

    await chooseFile(pdf('big.pdf', 6 * 1024 * 1024));
    expect(screen.getByText('File is too large. Maximum size is 5MB.')).toBeInTheDocument();
    expect(analyze()).toBeDisabled();

    // An empty selection changes nothing.
    await act(async () => {
      fireEvent.change(fileInput(), { target: { files: [] } });
    });
    expect(screen.getByText('File is too large. Maximum size is 5MB.')).toBeInTheDocument();
  });

  it('accepts a dropped PDF and highlights the zone while dragging', async () => {
    await renderDashboard();
    fireEvent.dragOver(dropZone());
    expect(dropZone()).toHaveClass('bg-primary/5');
    fireEvent.dragLeave(dropZone());
    expect(dropZone()).not.toHaveClass('bg-primary/5');

    // A drop without files is ignored.
    fireEvent.drop(dropZone(), { dataTransfer: { files: [] } });
    expect(analyze()).toBeDisabled();

    fireEvent.drop(dropZone(), { dataTransfer: { files: [pdf('dropped.pdf', 2 * 1024 * 1024)] } });
    expect(screen.getByText('dropped.pdf')).toBeInTheDocument();
    expect(screen.getByText(/2\.00 MB/)).toBeInTheDocument();
    expect(analyze()).toBeEnabled();
  });

  it('opens the file picker from the drop zone by click, Enter or Space only', async () => {
    const click = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {});
    await renderDashboard();
    fireEvent.click(dropZone());
    fireEvent.keyDown(dropZone(), { key: 'Enter' });
    fireEvent.keyDown(dropZone(), { key: ' ' });
    fireEvent.keyDown(dropZone(), { key: 'a' });
    expect(click).toHaveBeenCalledTimes(3);
  });

  it('uploads an AI-parsed resume and goes to the profile', async () => {
    vi.mocked(uploadResume).mockResolvedValue({ success: true, data: { source: 'ai' } } as never);
    const click = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {});
    await renderDashboard();
    const file = pdf();
    await chooseFile(file);
    await act(async () => fireEvent.click(analyze()));

    expect(uploadResume).toHaveBeenCalledWith(file);
    expect(screen.getByText('Analysis complete!')).toBeInTheDocument();
    // While loading, the drop zone does not reopen the picker.
    fireEvent.click(dropZone());
    fireEvent.keyDown(dropZone(), { key: 'Enter' });
    expect(click).not.toHaveBeenCalled();

    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(mockNavigate).toHaveBeenCalledWith('/profile');
  });

  it('reports a basic parse after upload', async () => {
    vi.mocked(uploadResume).mockResolvedValue({ success: true, data: { source: 'heuristic' } } as never);
    await renderDashboard();
    await chooseFile(pdf());
    await act(async () => fireEvent.click(analyze()));
    expect(screen.getByText('Analysis complete (basic parse)!')).toBeInTheDocument();
    expect(screen.getByText('AI analysis unavailable')).toBeInTheDocument();
  });

  it('goes to the profile when the upload succeeds without data', async () => {
    vi.mocked(uploadResume).mockResolvedValue({ success: true } as never);
    await renderDashboard();
    await chooseFile(pdf());
    await act(async () => fireEvent.click(analyze()));
    expect(screen.getByText('Analysis complete!')).toBeInTheDocument();
    expect(screen.getByText('On file')).toBeInTheDocument();
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(mockNavigate).toHaveBeenCalledWith('/profile');
  });

  it('shows the server message, or a default, when the upload is rejected', async () => {
    vi.mocked(uploadResume)
      .mockResolvedValueOnce({ success: false, message: 'Unreadable PDF' } as never)
      .mockResolvedValueOnce({ success: false } as never);
    await renderDashboard();
    await chooseFile(pdf());

    await act(async () => fireEvent.click(analyze()));
    expect(screen.getByText('Unreadable PDF')).toBeInTheDocument();
    expect(screen.queryByText('Reading your resume')).not.toBeInTheDocument();

    await act(async () => fireEvent.click(analyze()));
    expect(screen.getByText('Failed to process resume')).toBeInTheDocument();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('shows the response message, or a default, when the upload throws', async () => {
    vi.mocked(uploadResume)
      .mockRejectedValueOnce({ response: { data: { message: 'Quota exceeded' } } })
      .mockRejectedValueOnce(new Error('Network Error'));
    await renderDashboard();
    await chooseFile(pdf());

    await act(async () => fireEvent.click(analyze()));
    expect(screen.getByText('Quota exceeded')).toBeInTheDocument();

    await act(async () => fireEvent.click(analyze()));
    expect(screen.getByText('An error occurred during processing')).toBeInTheDocument();
  });

  it('links to a new interview and to resume match', async () => {
    await renderDashboard();
    fireEvent.click(screen.getByRole('button', { name: /start interview/i }));
    expect(mockNavigate).toHaveBeenCalledWith('/new-interview');
    fireEvent.click(screen.getByRole('button', { name: /check how your resume fits a job/i }));
    expect(mockNavigate).toHaveBeenCalledWith('/resume-match');
  });
});
