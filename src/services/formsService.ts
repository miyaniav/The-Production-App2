/**
 * Google Forms Integration Service
 * Uses Google Forms API v1 (https://forms.googleapis.com/v1/forms)
 * Scopes: forms.body, forms.responses.readonly
 */

export interface FormQuestionItem {
  title: string;
  description?: string;
  required?: boolean;
  type: 'SHORT_ANSWER' | 'PARAGRAPH' | 'MULTIPLE_CHOICE' | 'CHECKBOXES' | 'SCALE';
  options?: string[]; // For MULTIPLE_CHOICE or CHECKBOXES
  lowLabel?: string;  // For SCALE
  highLabel?: string; // For SCALE
}

export interface CreatedFormResult {
  formId: string;
  responderUri: string;
  editUri: string;
  title: string;
  description?: string;
  createdAt: string;
  templateType?: string;
  responsesCount?: number;
}

export interface FormResponseEntry {
  responseId: string;
  createTime: string;
  lastSubmittedTime: string;
  answers: Record<string, { questionId: string; textAnswers?: { answers: Array<{ value: string }> } }>;
}

export interface FormTemplate {
  id: string;
  name: string;
  category: string;
  description: string;
  questions: FormQuestionItem[];
}

export const AV_FORM_TEMPLATES: FormTemplate[] = [
  {
    id: 'tpl-intake',
    name: 'AV Event Technical Rider & Client Intake',
    category: 'Production Intake',
    description: 'Collect venue specs, ceiling heights, power distro needs, room capacity, and audio/video preferences from client.',
    questions: [
      {
        title: 'Event Title & Organization Name',
        description: 'Provide the official event name and hosting organization',
        required: true,
        type: 'SHORT_ANSWER',
      },
      {
        title: 'Venue Name, Address & Ballroom / Room Number',
        description: 'e.g. Bradenton Area Convention Center - Longboat Key Ballroom',
        required: true,
        type: 'PARAGRAPH',
      },
      {
        title: 'Load-In Date & Earliest Venue Access Call Time',
        required: true,
        type: 'SHORT_ANSWER',
      },
      {
        title: 'Event Show Dates & Operating Hours',
        required: true,
        type: 'PARAGRAPH',
      },
      {
        title: 'Expected Attendee Count & Seating Arrangement',
        description: 'e.g. 450 guests, banquet round tables of 10 with center aisle',
        required: true,
        type: 'SHORT_ANSWER',
      },
      {
        title: 'Audio Microphone Requirements',
        description: 'Select all mic types needed on stage and podiums',
        required: false,
        type: 'CHECKBOXES',
        options: [
          'Podium Gooseneck Microphone (Dual redundant)',
          'Wireless Handheld Mics (for Q&A and emcees)',
          'Wireless Lavalier / Headset Mics (for keynote speakers)',
          'Panel Discussion Tabletop Microphones (4-8 mics)',
          'Band / Musical Performance Audio Staging',
        ],
      },
      {
        title: 'Projection & Video Display Specifications',
        description: 'Select desired visual presentation surfaces',
        required: false,
        type: 'CHECKBOXES',
        options: [
          'Dual 16ft Fast-Fold Screens with 9,000 Lumen Laser Projectors',
          'Single 12ft Center Projection Screen with 7,000 Lumen Projector',
          'Confidence Monitors for Presenters (Downstage 55" Displays)',
          'High-Definition LED Video Wall Backdrop',
          'Livestreaming Multi-Camera Broadcast & Recording',
        ],
      },
      {
        title: 'Stage Lighting & Ballroom Decor Lighting',
        description: 'Select desired production lighting options',
        required: false,
        type: 'CHECKBOXES',
        options: [
          'Warm White Stage Key & Fill Lighting (Source Four LED)',
          'Wireless Battery Up-lights around Ballroom Perimeter (Brand Colors)',
          'Custom Gobo / Monogram Projector for Logo Projection',
          'Automated Moving Head Profile Spots for Stage Accents',
        ],
      },
      {
        title: 'Dedicated Power & Shore Power Availability',
        description: 'Does the venue provide a 3-phase 100A or 200A camlock disconnect?',
        required: true,
        type: 'MULTIPLE_CHOICE',
        options: [
          'Yes, 100A or 200A 3-Phase Camlock Distro Available',
          'Standard 20A Wall Outlets Only (Warehouse will supply distro box)',
          'Unsure - AV Crew needs to conduct site survey',
        ],
      },
      {
        title: 'Special Technical Requests & Production Notes',
        description: 'Playback laptop audio DIs, press feed distro, teleprompter, cue lights, etc.',
        required: false,
        type: 'PARAGRAPH',
      },
    ],
  },
  {
    id: 'tpl-feedback',
    name: 'Post-Show Client Satisfaction & AV Evaluation',
    category: 'Client Quality Review',
    description: 'Gather feedback on sound intelligibility, lighting mood, projection brightness, and crew professionalism.',
    questions: [
      {
        title: 'Client / Event Name',
        required: true,
        type: 'SHORT_ANSWER',
      },
      {
        title: 'Overall Audio Quality & Vocal Intelligibility',
        description: 'How clearly could speech and music be heard throughout the venue?',
        required: true,
        type: 'SCALE',
        lowLabel: 'Poor / Muffled',
        highLabel: 'Flawless & Crisp',
      },
      {
        title: 'Visual Presentation, Projector Sharpness & Display Quality',
        description: 'Was slide text legible, colors vibrant, and video playback glitch-free?',
        required: true,
        type: 'SCALE',
        lowLabel: 'Unsatisfactory',
        highLabel: 'Exceptional',
      },
      {
        title: 'Stage Lighting & Room Atmosphere',
        description: 'Did the lighting enhance the stage presence and ballroom aesthetic?',
        required: true,
        type: 'SCALE',
        lowLabel: 'Too Dark / Glare',
        highLabel: 'Perfect Ambience',
      },
      {
        title: 'Crew Professionalism, Punctuality & Responsiveness',
        description: 'Rate our A1, V1, L1, and stage technicians on professionalism and communication.',
        required: true,
        type: 'SCALE',
        lowLabel: 'Needs Improvement',
        highLabel: 'Outstanding Team',
      },
      {
        title: 'Did the event start on time with all technical rehearsals completed?',
        required: true,
        type: 'MULTIPLE_CHOICE',
        options: [
          'Yes, ahead of schedule with full tech rehearsal',
          'Yes, right on time',
          'Slight delay due to client presentation files',
          'Experienced technical delays',
        ],
      },
      {
        title: 'Any specific technician or crew member who went above and beyond?',
        required: false,
        type: 'SHORT_ANSWER',
      },
      {
        title: 'Suggestions for future productions or additional equipment you would recommend:',
        required: false,
        type: 'PARAGRAPH',
      },
    ],
  },
  {
    id: 'tpl-crew-confirmation',
    name: 'Crew Call & Shift Confirmation Questionnaire',
    category: 'Labor Dispatch',
    description: 'Confirm technician call times, role assignments, uniform standards, and gear readiness.',
    questions: [
      {
        title: 'Technician Full Name & Contact Phone',
        required: true,
        type: 'SHORT_ANSWER',
      },
      {
        title: 'Assigned Show & Venue Call Time Confirmation',
        description: 'Please confirm acceptance of call time (show blacks attire, safety boots, PPE, C-wrench).',
        required: true,
        type: 'MULTIPLE_CHOICE',
        options: [
          'Confirmed: I will arrive 15 minutes before call time in full show blacks',
          'Conflict: I need to request a modified call time',
          'Declined: Unavailable for this shift call',
        ],
      },
      {
        title: 'Primary Operating Role for Shift',
        required: true,
        type: 'MULTIPLE_CHOICE',
        options: [
          'A1 Lead Audio Engineer (FOH Mix & Dante)',
          'A2 Stage Audio Tech (RF Mics & Stage Box)',
          'V1 Lead Video Director / Switcher Op',
          'L1 Lighting Designer / Board Operator',
          'General Stagehand / Rigging Grip',
        ],
      },
      {
        title: 'Do you have personal production tools required for this position?',
        description: 'e.g. C-wrench, multi-meter, headphones, flashlight, gaff tape',
        required: true,
        type: 'MULTIPLE_CHOICE',
        options: [
          'Yes, fully equipped with personal kit',
          'Partial, warehouse kit required',
        ],
      },
      {
        title: 'Special Travel, Parking or Crew Meal Restrictions',
        required: false,
        type: 'SHORT_ANSWER',
      },
    ],
  },
];

/**
 * Creates a new Google Form using Google Forms API v1
 */
export async function createGoogleForm(
  title: string,
  description: string,
  questions: FormQuestionItem[],
  accessToken: string
): Promise<CreatedFormResult> {
  // Step 1: Create initial empty Form
  const createRes = await fetch('https://forms.googleapis.com/v1/forms', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      info: {
        title: title.trim(),
        documentTitle: title.trim(),
      },
    }),
  });

  if (!createRes.ok) {
    const errData = await createRes.json().catch(() => ({}));
    throw new Error(
      errData.error?.message ||
        `Google Forms API Error (${createRes.status}): Failed to initialize new form`
    );
  }

  const formMeta = await createRes.json();
  const formId = formMeta.formId;

  // Step 2: BatchUpdate to set description and populate questions
  const requests: any[] = [];

  if (description) {
    requests.push({
      updateFormInfo: {
        info: {
          description: description.trim(),
        },
        updateMask: 'description',
      },
    });
  }

  questions.forEach((q, index) => {
    let questionItemObj: any = {
      question: {
        required: !!q.required,
      },
    };

    if (q.type === 'SHORT_ANSWER') {
      questionItemObj.question.textQuestion = {
        paragraph: false,
      };
    } else if (q.type === 'PARAGRAPH') {
      questionItemObj.question.textQuestion = {
        paragraph: true,
      };
    } else if (q.type === 'MULTIPLE_CHOICE') {
      questionItemObj.question.choiceQuestion = {
        type: 'RADIO',
        options: (q.options || ['Yes', 'No']).map((opt) => ({ value: opt })),
        shuffle: false,
      };
    } else if (q.type === 'CHECKBOXES') {
      questionItemObj.question.choiceQuestion = {
        type: 'CHECKBOX',
        options: (q.options || ['Option 1', 'Option 2']).map((opt) => ({ value: opt })),
        shuffle: false,
      };
    } else if (q.type === 'SCALE') {
      questionItemObj.question.scaleQuestion = {
        low: 1,
        high: 5,
        lowLabel: q.lowLabel || 'Poor',
        highLabel: q.highLabel || 'Excellent',
      };
    }

    requests.push({
      createItem: {
        item: {
          title: q.title,
          description: q.description || '',
          questionItem: questionItemObj,
        },
        location: {
          index: requests.length,
        },
      },
    });
  });

  if (requests.length > 0) {
    const updateRes = await fetch(
      `https://forms.googleapis.com/v1/forms/${encodeURIComponent(formId)}:batchUpdate`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ requests }),
      }
    );

    if (!updateRes.ok) {
      const updateErr = await updateRes.json().catch(() => ({}));
      console.warn('BatchUpdate error on form questions (form was created):', updateErr);
    }
  }

  return {
    formId,
    responderUri: formMeta.responderUri || `https://docs.google.com/forms/d/e/${formId}/viewform`,
    editUri: `https://docs.google.com/forms/d/${formId}/edit`,
    title,
    description,
    createdAt: new Date().toISOString(),
    responsesCount: 0,
  };
}

/**
 * Fetch form details from Google Forms API
 */
export async function getGoogleForm(formId: string, accessToken: string): Promise<any> {
  const safeFormId = encodeURIComponent(formId.trim());
  const res = await fetch(`https://forms.googleapis.com/v1/forms/${safeFormId}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error?.message || `Failed to fetch form: ${res.statusText}`);
  }

  return await res.json();
}

/**
 * Fetch form responses from Google Forms API
 */
export async function getGoogleFormResponses(
  formId: string,
  accessToken: string
): Promise<{ responses: FormResponseEntry[] }> {
  const safeFormId = encodeURIComponent(formId.trim());
  const res = await fetch(`https://forms.googleapis.com/v1/forms/${safeFormId}/responses`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error?.message || `Failed to fetch form responses: ${res.statusText}`);
  }

  const data = await res.json();
  return { responses: data.responses || [] };
}
