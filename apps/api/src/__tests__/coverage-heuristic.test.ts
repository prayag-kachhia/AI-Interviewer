import { describe, it, expect } from 'vitest';
import {
  extractResumeHeuristically,
  hasContactInfo,
  hasResumeSection,
} from '../services/heuristic.service';

describe('heuristic.service: edge-case parsing paths', () => {
  it('treats empty text as having no contact info and no resume section', () => {
    expect(hasContactInfo('')).toBe(false);
    expect(hasResumeSection('')).toBe(false);
  });

  it('does not mistake a digit-heavy line that is not phone-shaped for a phone number', () => {
    // Enough digits and punctuation to pass the cheap pre-check, but no phone-shaped run.
    expect(hasContactInfo('Built in 1234 (a) (b) (c) (d)')).toBe(false);
  });

  it('ignores page markers even when they contain a section word', () => {
    expect(hasResumeSection('Page 1 skills\n-- 1 of 2 -- experience')).toBe(false);
    expect(hasResumeSection('Page 1\nSkills')).toBe(true);
  });

  it('falls back to safe defaults for an empty document', () => {
    const profile = extractResumeHeuristically('');

    expect(profile).toEqual({
      name: 'Candidate',
      email: '',
      phone: '',
      summary:
        'Dedicated professional with experience in technology and engineering. Demonstrated expertise in project delivery, problem-solving, and collaboration.',
      skills: [],
      education: [],
      experience: [],
      projects: [],
      certifications: [],
      achievements: [],
      languages: ['English'],
    });
  });

  it('parses bulleted experience, education and projects, skipping noise lines', () => {
    const text = [
      'Curriculum Vitae',
      'Built in 1234 (a) (b) (c) (d)',
      'Asha Patel',
      '-- 1 of 2 --',
      'Skills',
      'Docker, K, An extremely long description that exceeds thirty characters',
      'Experience',
      '• Built REST APIs',
      '- Led a team of four',
      'Improved latency by 30%',
      '* Mentored interns',
      '2021 Joined Acme as an engineer',
      'Education',
      'B.Tech in Computer Science, DA-IICT',
      '- MSc',
      'Projects',
      '• AI Interviewer',
      'Voice mock interviews',
      '- Resume Parser',
      '* Portfolio',
      'Languages',
      'Hindi and English',
    ].join('\n');

    const profile = extractResumeHeuristically(text);

    // "Curriculum Vitae" is skipped and the 7-word digit line is too long to be a name.
    expect(profile.name).toBe('Asha Patel');
    // The digit-heavy line is not phone-shaped, so no phone is invented.
    expect(profile.phone).toBe('');
    // The page marker is dropped from the summary section.
    expect(profile.summary).toBe('Curriculum Vitae Built in 1234 (a) (b) (c) (d) Asha Patel');
    // One-letter and over-long skill fragments are filtered out.
    expect(profile.skills).toEqual(['REST', 'Docker', 'AI']);
    expect(profile.experience).toEqual([
      'Built REST APIs',
      'Led a team of four - Improved latency by 30%',
      'Mentored interns',
      '2021 Joined Acme as an engineer',
    ]);
    // "MSc" is too short to count as an education entry.
    expect(profile.education).toEqual(['B.Tech in Computer Science, DA-IICT']);
    expect(profile.projects).toEqual([
      'AI Interviewer: Voice mock interviews',
      'Resume Parser',
      'Portfolio',
    ]);
    expect(profile.languages).toEqual(['English', 'Hindi']);
  });

  it('builds a summary from the top skills when the resume starts with a section header', () => {
    const profile = extractResumeHeuristically(
      ['SKILLS', 'Kubernetes', 'PROJECTS', 'Portfolio website', '- Chat app'].join('\n')
    );

    // With no summary lines, the first short multi-word line becomes the name.
    expect(profile.name).toBe('Portfolio website');
    expect(profile.summary).toBe(
      'Portfolio website is a dedicated professional with experience in Kubernetes. Demonstrated expertise in project delivery, problem-solving, and collaboration.'
    );
    expect(profile.projects).toEqual(['Portfolio website', 'Chat app']);
  });

  it('uses the first line as the name and drops empty bullet entries', () => {
    const profile = extractResumeHeuristically(['Experience', '-', 'Projects', '•'].join('\n'));

    expect(profile.name).toBe('Experience');
    expect(profile.experience).toEqual([]);
    expect(profile.projects).toEqual([]);
    expect(profile.summary).toBe(
      'Experience is a dedicated professional with experience in technology and engineering. Demonstrated expertise in project delivery, problem-solving, and collaboration.'
    );
  });
});
