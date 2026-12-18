// Calendar feeds (src/kernel/ics.js): repeats, exceptions, moved and cancelled occurrences, all-day
// events, UTC and named time zones (including Outlook's Windows names), durations, folded lines,
// and daylight-saving changes. Runs in New York time.
process.env.TZ='America/New_York';
const {occurrences,parseEvents,wallToMs}=await import('../src/kernel/ics.js');
const results=[];const check=(name,ok,detail='')=>{results.push(!!ok);console.log((ok?'PASS ':'FAIL ')+name+(ok?'':'\n  '+detail));};
const ny=(s)=>new Date(s).getTime(),local=ms=>{const d=new Date(ms);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;};
const cal=(...events)=>['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Google Inc//Google Calendar 70.9054//EN',...events.flat(),'END:VCALENDAR'].join('\r\n');
const ev=(lines)=>['BEGIN:VEVENT',...lines,'END:VEVENT'];

const weekly=cal(
 ev(['DTSTART;TZID=America/New_York:20261006T090000','DTEND;TZID=America/New_York:20261006T100000','RRULE:FREQ=WEEKLY;BYDAY=TU,TH','EXDATE;TZID=America/New_York:20261110T090000','UID:standup@google.com','SUMMARY:Team stand\\, up','BEGIN:VALARM','TRIGGER:-PT10M','END:VALARM']),
 ev(['DTSTART;TZID=America/New_York:20261112T103000','DTEND;TZID=America/New_York:20261112T110000','RECURRENCE-ID;TZID=America/New_York:20261112T090000','UID:standup@google.com','SUMMARY:Team stand\\, up (moved)']),
 ev(['DTSTART;TZID=America/New_York:20261117T090000','DTEND;TZID=America/New_York:20261117T100000','RECURRENCE-ID;TZID=America/New_York:20261117T090000','UID:standup@google.com','STATUS:CANCELLED','SUMMARY:Team stand\\, up']));
let o=occurrences(weekly,ny('2026-11-08T00:00:00'),ny('2026-11-21T00:00:00'));
check('weekly on two days, minus an excluded date, with one occurrence moved and one cancelled',
 JSON.stringify(o.map(x=>local(x.start)+' '+x.title))===JSON.stringify(['2026-11-12 10:30 Team stand, up (moved)','2026-11-19 09:00 Team stand, up']),JSON.stringify(o.map(x=>local(x.start)+' '+x.title)));
check('a moved occurrence keeps its original identity (so an accepted entry can follow it)',o[0].key==='standup@google.com|'+ny('2026-11-12T09:00:00'));
o=occurrences(weekly,ny('2026-10-26T00:00:00'),ny('2026-11-07T00:00:00'));
check('9:00 New York stays 9:00 across the end of daylight saving (Nov 1)',o.every(x=>local(x.start).endsWith('09:00'))&&o.length===4,JSON.stringify(o.map(x=>local(x.start))));

const misc=cal(
 ev(['DTSTART:20261110T143000Z','DTEND:20261110T153000Z','UID:utc','SUMMARY:Call with Lagos']),
 ev(['DTSTART;VALUE=DATE:20261111','DTEND;VALUE=DATE:20261112','UID:allday','SUMMARY:Veterans Day']),
 ev(['DTSTART;TZID=America/New_York:20260925T170000','DURATION:PT45M','RRULE:FREQ=MONTHLY;BYDAY=-1FR;COUNT=3','UID:lastfri','SUMMARY:Monthly review']),
 ev(['DTSTART;TZID=Eastern Standard Time:20261113T130000','DTEND;TZID=Eastern Standard Time:20261113T140000','UID:outlook','SUMMARY:Outlook lunch with a very long title that the','  server folded across lines']),
 ev(['DTSTART;TZID=Europe/Paris:20261112T180000','DTEND;TZID=Europe/Paris:20261112T190000','UID:paris','SUMMARY:Paris call']),
 ev(['DTSTART;TZID=America/New_York:20150101T060000','DTEND;TZID=America/New_York:20150101T061500','RRULE:FREQ=DAILY;UNTIL=20261112T110000Z','UID:old-daily','SUMMARY:Since 2015']));
o=occurrences(misc,ny('2026-11-10T00:00:00'),ny('2026-12-31T00:00:00'));
const at=t=>o.filter(x=>x.title===t).map(x=>x.allDay?x.date+' all day':local(x.start)+'–'+local(x.end).slice(11));
check('UTC times are converted to local time',JSON.stringify(at('Call with Lagos'))===JSON.stringify(['2026-11-10 09:30–10:30']),JSON.stringify(at('Call with Lagos')));
check('whole-day events carry their date',JSON.stringify(at('Veterans Day'))===JSON.stringify(['2026-11-11 all day']));
check('monthly on the last Friday, with a duration and a count of 3 (Sep, Oct, Nov)',JSON.stringify(at('Monthly review'))===JSON.stringify(['2026-11-27 17:00–17:45']),JSON.stringify(at('Monthly review')));
check('Outlook\'s Windows zone names and folded lines are understood',JSON.stringify(at('Outlook lunch with a very long title that the server folded across lines'))===JSON.stringify(['2026-11-13 13:00–14:00']),JSON.stringify(o.map(x=>x.title)));
check('another time zone is converted (18:00 Paris = 12:00 New York)',JSON.stringify(at('Paris call'))===JSON.stringify(['2026-11-12 12:00–13:00']));
check('a daily event since 2015 stops at its end date',JSON.stringify(at('Since 2015'))===JSON.stringify(['2026-11-10 06:00–06:15','2026-11-11 06:00–06:15','2026-11-12 06:00–06:15']),JSON.stringify(at('Since 2015')));
const t0=Date.now();for(let i=0;i<20;i++)occurrences(misc,ny('2026-11-10T00:00:00'),ny('2026-11-17T00:00:00'));
check(`fast enough to refresh often (${Math.round((Date.now()-t0)/20)} ms per feed)`,(Date.now()-t0)/20<200);
check('a garbage feed gives no events instead of an error',occurrences('<html>not a calendar</html>',0,Date.now()).length===0&&parseEvents('').length===0);
{const a=occurrences(cal(ev(['UID:x','DTSTART:20261110T140000Z','DTEND:20261110T150000Z','SUMMARY:A'])),0,ny('2027-01-01T00:00:00'));
 const b=occurrences(cal(ev(['UID:x','DTSTART:20261110T180000Z','DTEND:20261110T190000Z','SUMMARY:A'])),0,ny('2027-01-01T00:00:00'));
 check('a one-off event keeps its identity when it moves',a[0].key==='x'&&b[0].key==='x');}
// A meeting's details (v0.9.153): the invite's text as plain text, where to join, who.
{const {meetingInfo,plainText,joinLink}=await import('../src/kernel/ics.js');
 const one=occurrences(cal(ev(['UID:m','DTSTART:20261110T140000Z','DTEND:20261110T150000Z','SUMMARY:Sync','DESCRIPTION:Notes &amp\\; links<br><ul><li>One</li><li>Two</li></ul><a href="https://x.example.com/a?b=1&amp\\;c=2">doc</a> <a href="https://y.example.com">https://y.example.com</a>',
  'LOCATION:https://us02web.zoom.us/j/123456789?pwd=abc','ORGANIZER;CN="Lovelace, Ada":mailto:ada@example.com',...Array.from({length:70},(_,i)=>`ATTENDEE;CN=P${i};PARTSTAT=${i%2?'DECLINED':'ACCEPTED'}:mailto:p${i}@example.com`)])),0,ny('2027-01-01T00:00:00'))[0];
 check('occurrences carry the meeting\'s details, one object per event',!!one.info&&typeof one.info.description==='string'&&meetingInfo(parseEvents(cal(ev(['UID:z','DTSTART:20261110T140000Z','SUMMARY:z'])))[0]).description==='');
 check('HTML in a description is read as text, a link keeps its address, list items get a bullet',one.info.description==='Notes & links\n• One\n• Two\n\ndoc (https://x.example.com/a?b=1&c=2) https://y.example.com',JSON.stringify(one.info.description));
 check('a Zoom link in the location is where to join',JSON.stringify(one.info.join)===JSON.stringify({url:'https://us02web.zoom.us/j/123456789?pwd=abc',service:'Zoom'}));
 check('a quoted organizer name with a comma',one.info.organizer?.name==='Lovelace, Ada'&&one.info.organizer.email==='ada@example.com',JSON.stringify(one.info.organizer));
 check('at most 60 people kept, all of them counted',one.info.attendees.length===60&&one.info.attendeeCount===70&&one.info.attendees[1].status==='declined');
 check('Outlook\'s plain text: "text<link>" stays text, separator lines go',plainText('Join the meeting<https://teams.microsoft.com/l/meetup-join/19%3a1/0>\\n'.replace(/\\n/g,'\n')+'________________________________________________________________________________\nMeeting ID: 123')==='Join the meeting<https://teams.microsoft.com/l/meetup-join/19%3a1/0>\nMeeting ID: 123');
 check('Teams, Meet and Webex links are found in text; other links are not where to join',joinLink('see <https://teams.microsoft.com/l/meetup-join/19%3a1/0>.')?.service==='Microsoft Teams'&&joinLink('https://meet.google.com/abc-defg-hij')?.service==='Google Meet'&&joinLink('https://acme.webex.com/meet/ada')?.service==='Webex'&&joinLink('https://docs.example.com/x')===null);
 check('a long description is cut, and says so',meetingInfo({description:'x'.repeat(5000)}).description.length===4000&&meetingInfo({description:'x'.repeat(5000)}).description.endsWith('…'));}
check('wall time in a zone is the right instant',wallToMs(2026,3,8,3,0,0,'America/New_York')===Date.UTC(2026,2,8,7,0,0));
if(results.some(x=>!x)){console.error('FAIL ics');process.exit(1);}console.log('PASS ics');
