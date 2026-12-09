/**
 * The judge quick guide (#/judge-guide): what each event is, what to reward, what to watch for, and what helpful
 * feedback looks like. Criteria, time limits and disqualifications come from the ballots themselves (ballots.ts),
 * so the guide always matches the ballot a judge fills in.
 */
export type GuideEvent = { purpose: string; listenFor: string; goodComment: string; weakComment: string };

export const GUIDE: Record<string, GuideEvent> = {
  info: {
    purpose: 'A memorized speech the student wrote to teach the audience about a real topic. Visual aids are allowed.',
    listenFor: 'Did you learn something specific and new, and could you repeat the main points afterward?',
    goodComment: 'Your preview made the three points easy to follow. Your second point used one source; a second, newer source would make it stronger.',
    weakComment: 'Good job, interesting topic!',
  },
  persuasive: {
    purpose: 'A memorized speech the student wrote to convince the audience of a position, usually a problem and a solution.',
    listenFor: 'Is there a clear position, real evidence for it, and a reason you should care?',
    goodComment: 'The statistic about wait times hit hard. Your solution felt rushed: give it as much time as the problem.',
    weakComment: 'I didn’t agree with you.',
  },
  extemp: {
    purpose: 'The student drew a current-events question, prepared for about 30 minutes, then answered it with sources.',
    listenFor: 'Did they answer the exact question asked, early and clearly, with credible recent sources?',
    goodComment: 'You answered the question in your first 30 seconds, which I loved. Name your sources’ dates so I trust they’re current.',
    weakComment: 'Speak with more confidence.',
  },
  entertainment: {
    purpose: 'A memorized speech the student wrote to entertain while still making a real point.',
    listenFor: 'Was it funny or engaging, and did it still have something to say?',
    goodComment: 'The callback in your conclusion got a big laugh. The middle section drifted from your point; tie each joke back to it.',
    weakComment: 'Not very funny.',
  },
  oid: {
    purpose: 'A group performs a cutting from a play, using voice and body to suggest the characters and scenes.',
    listenFor: 'Can you tell every character apart, and does the group work together as one story?',
    goodComment: 'Each of you had a clear, distinct character. The ending came quickly; slow the last scene so it lands.',
    weakComment: 'Too much going on.',
  },
  poi: {
    purpose: 'One performer weaves several pieces of literature (prose, poetry, drama) into a program around a theme.',
    listenFor: 'Is the theme clear, and do the pieces build on each other rather than just sit side by side?',
    goodComment: 'Your theme of “home” came through in every piece. Your transitions between pieces were abrupt; mark them with a change in voice or focus.',
    weakComment: 'Confusing.',
  },
  poetry: {
    purpose: 'One performer interprets one or more poems, with an introduction that frames them.',
    listenFor: 'Do the words come alive, and do you understand what the poet meant?',
    goodComment: 'Your pauses before the last stanza gave it weight. Some lines were rushed; let the strongest images breathe.',
    weakComment: 'Nice poem.',
  },
  serious: {
    purpose: 'One performer interprets a serious piece of prose or drama, suggesting the characters rather than fully acting them out.',
    listenFor: 'Are the emotions believable and earned, and is each character distinct?',
    goodComment: 'The quiet moment before the climax was powerful. The narrator and the mother sounded alike; give each a different pitch or focus.',
    weakComment: 'Sad.',
  },
  humorous: {
    purpose: 'One performer interprets a humorous piece of prose or drama, suggesting several characters.',
    listenFor: 'Is it funny because of strong, consistent characters and timing, not just loud volume?',
    goodComment: 'Your timing on the phone-call scene was great. The grandmother’s voice slipped late in the piece; keep it consistent.',
    weakComment: 'Too silly.',
  },
  duet: {
    purpose: 'Two performers act a scene from a play together, with movement and eye contact allowed.',
    listenFor: 'Do they listen and react to each other, so the scene feels alive rather than recited?',
    goodComment: 'You reacted to each other’s lines, which made the argument feel real. Watch your blocking upstage; I lost your faces.',
    weakComment: 'Good chemistry.',
  },
  duo: {
    purpose: 'Two performers interpret a scene facing the audience, using off-stage focus instead of looking at each other.',
    listenFor: 'Is the off-stage focus consistent, and do the two performers feel connected anyway?',
    goodComment: 'Your focal points matched perfectly in the opening. In the kitchen scene they drifted apart; pick a shared spot and hold it.',
    weakComment: 'Look at each other more.',
  },
  impromptu: {
    purpose: 'The student draws a short prompt and has seven minutes in all to prepare and speak.',
    listenFor: 'Did they find a clear angle on the prompt and support it, rather than talking around it?',
    goodComment: 'Your interpretation of the quote was creative and clear. Your second example was general; a specific story would have helped.',
    weakComment: 'Needed more prep.',
  },
};

export const FEEDBACK_TIPS = [
  { title: 'Name one thing that worked', detail: 'Be specific: a moment, a line, a choice. Students keep doing what you point out.' },
  { title: 'Name one thing to work on next', detail: 'Pick the most important one, not ten small ones. Say what to try, not only what was wrong.' },
  { title: 'Tie it to the ballot', detail: 'Use the ballot’s sections (like Organization or Vocal qualities) so coaches can turn your comment into a practice goal.' },
  { title: 'Explain your rank', detail: 'One sentence on why this speaker placed where they did helps more than anything else you write.' },
];

/** Things every new judge asks. */
export const JUDGE_BASICS = [
  'Rank every speaker in the room from first down, with no ties. First is best.',
  'Give each a rating from 35 to 50. Ratings can tie; ranks can’t.',
  'Time every speaker. Going more than 30 seconds over the limit lowers them one rank; Orator flags it for you.',
  'Judge only what happened in the round. Don’t compare with other rounds or other judges.',
  'Keep comments about the performance, never about the student’s looks, clothing or identity.',
  'Don’t talk with competitors about ranks during the tournament. Your ballot is your feedback.',
];
