# Augur: 3-minute demo video (winter edition)

**0:00 to 0:20 · The problem (landing page on screen)**
"Winter on campus isn't a holiday. December is endsems, short grey days, and a winter break that empties the hostel for everyone who can't go home. It's when students quietly get worse, and counsellors usually find out too late. Augur gets students through that season."

**0:20 to 1:15 · Student (create a new account live)**
- Sign up. "No name needed. I'm 'Quiet Falcon'." Accept privacy.
- Daily check-in pops up: pick "bad", chips "anxious", "under 5h", "exam prep", "missing home". Save.
- Home: "Your winter with Augur" card. Tap "Staying back this break?" → Yes → "there's a New Year's Eve bonfire for everyone on campus". Show Gentle resolutions.
- Talk to Augur in Hinglish: "endsems paas aa gaye aur ghar bhi nahi ja raha, akela lag raha hai". Show the reply, "Augur senses" chip and a technique card.
- Type a crisis line → the crisis sheet opens (Tele-MANAS 14416).

**1:15 to 2:30 · Counsellor**
- Today: the red live alert. "Augur stopped the AI and paged the on-call counsellor."
- Live alert: tick "Call the student". Point at the 15-minute response clock.
- Back on Today: **Winter break watch**: "6 students are staying on campus, 2 are declining."
- Open AUG-4821: the score with plain reasons ("mood lower than their own usual, began around 10 Dec"), "what you can see" consent card. Send an anonymous invite.
- Show the student's Home with the invite. Then the session workspace: assign "Morning sun walk" and "Sleep wind-down" as homework.

**2:30 to 3:00 · How it's built**
- "Runs on AWS: Cognito, API Gateway, 11 Lambda functions, DynamoDB, EventBridge for nightly insights and reminders, SNS crisis paging, SES email reminders, Polly voice, Amplify Hosting, one SAM template."
- "The early-warning engine is Bayesian: each student against their own baseline, missed check-ins count, and it learns from counsellor outcomes. On simulated cohorts it catches 2 to 3 times more declines than fixed rules at the same false-alarm rate."
- Close: "Augur: get through the hardest season of college."
