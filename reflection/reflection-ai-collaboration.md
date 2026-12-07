# me + AI making a game about being an intern (the long version)

**Game:** 转正倒计时 (Intern Countdown)
**Name / NetID:** [missing]
**Team:** [missing: solo or team, and who did what]
**Made with:** a web game. Three.js + TypeScript + Vite on the front, a Node.js room server for multiplayer. Fun fact: there is not a single imported 3D model in this thing. Every desk, train and elevator is built from code.

![Home page of the game](img/menu.jpg)
*the home page. create a room, join with a 4 digit code, or go solo.*

**What the game is, in one breath:** 2 to 8 players, first person. you are an intern. five days. every morning you fight for the sink, cross traffic, take the subway, wait for the elevator, then grind tasks for KPI while hiding from the director and messing with your coworkers. top third gets hired. everyone else leaves with a cardboard box.

**tl;dr for people who scroll:**
- the AI wrote basically all the code. I played every build and complained. the complaints were the actual design work.
- almost nothing in the final game was in the first plan. it grew out of "this happened, which caused that, so we changed this".
- "all tests pass" turned out to mean way less than I thought. a human with a keyboard finds different problems than an agent with a script. that's Case 12 and it's the main point of this whole thing.

**How to read this.** twelve cases, in the order they happened, from the first prompt in mid November to the day I wrote this in December. every case has the same three beats because that's honestly how the project went:

> **what happened** → **what that caused** → **so we decided**

Case 8 is the required "working episode". Case 10 is the required "rejection". the map (`ai-collaboration-map.html`) uses the same twelve numbers.

---

## who did what (tools and roles)

| Tool | What I actually used it for |
|---|---|
| **Claude Code** (inside VS Code) | basically all the code. game rules, the multiplayer server, the 3D scenes, the HUD, the cutscenes, the English translation layer, the install script for the second computer. also design in the sense that when I said "make it more exciting" it proposed the actual mechanics. |
| **Claude Code sub-agents** | parallel workers. when I sent a message with ten problems, the main session split them up: one agent on the subway, one on the elevators and the lobby, one on the plaza and traffic, one on the shuttle van and the crate carrying, one on the supervisor day, one on the English version, one on sound. each one wrote back a report at the end. |
| **Claude Code's automated testing** | unit tests on the game rules (81 at the first big milestone, about 300 at the end) and a headless browser that a script drives around to take screenshots. this is the "playtest analysis" part, and Case 12 is about how far it can be trusted. |
| **Claude Code web search** | finding free sound recordings (public domain) for the home, the street, the subway and the warehouse, and checking the license on each file's own page. |
| [missing: any other AI tool you used, e.g. for art, music, writing] | [missing] |

**My job vs its job.** ngl I did not write this code line by line. My job was: decide what the game is, play every single build, and say what feels wrong. Its job was turning "this feels wrong" into code. So most of my prompts were not "write a function". They were complaints. Like, a LOT of complaints. I counted the messages in the chat log for this reflection: roughly sixty from me over about three weeks, and maybe five of them contain anything technical.

![In game HUD on day one](img/hud-day1.jpg)
*what a player sees on day one. countdown top left, live KPI ranking under it, to-do list on the right. almost every box on this screen exists because a playtest went badly without it. I'll point back to this picture a few times.*

---

## Case 1: four pictures and "this all looks too rough"

**what happened.** the very first prompt was four reference images and one paragraph. I asked for a multiplayer game on the theme "intern", in the art style and character look of those pictures, in the spirit of a Steam party game I like about a terrible class of students. I asked for an outline first, then to start building. I also said up front: multiple different scenes, multiple different tasks, and a world that feels complete.

the AI came back with an outline and then a first playable build: one office floor, some tasks, a boss walking around.

**what that caused.** I opened it and my reaction was that everything looked thrown together. my message: "I need to add art now, outside scenes and inside scenes. everything right now is too rough, not detailed enough." it did a detail pass. then I actually walked around the office and it didn't feel like an office. three specific things:
1. the elevator should open facing the reception desk. it didn't. no real company is laid out like that.
2. the desks weren't packed tightly enough. it looked like a showroom.
3. the restrooms had no men's and women's side.

![The office floor](img/office.jpg)
*the office after the layout complaints. desks packed into cubicle rows, coworkers on every side. the neon sign says "the grind never stops".*

**so we decided.** the office got rebuilt around how a real floor is laid out, and I learned the first rule of working with this thing: the AI's first version of a *space* is a list of rooms. it has the right rooms. it does not know how people walk through them. I only see that by walking through them myself. this exact problem comes back much bigger in Case 11.

---

## Case 2: "not exciting enough" (one office turned into a whole day)

**what happened.** two days later I started the build again and played it properly. it was a first person office where you walk to a thing, press a key, and the task is done. and I literally couldn't find one of the characters I was supposed to find.

my message, translated: "it's not exciting enough! make it more exciting! and there should be different scenes, like leaving from home, the way to work, or a day sent out to another site. right now it's too samey, and I can't find Lao Zhang at all. I need at least five different scenes, it shouldn't just be office time."

**what that caused.** this one message is why the game has the shape it has. the AI proposed turning each day into a route: shared apartment → street → subway → office tower → work, plus "away days" at a warehouse. I said go, and added: when several people play, there should be competition between players, the fun kind.

then the complaints got specific as each new scene showed up:
- the bedroom was too simple, flat lighting, things clipping through each other. redo it.
- the player should be able to jump.
- the crosswalk looks like it's facing the wrong way.
- every task ends the second you walk up and press the key. that's not a task. levels need to build up, not end the moment they start.
- besides competing there should be things you do *together*.
- the bathroom mirror should actually show you.

![The shared apartment](img/home.jpg)
*the shared apartment where every day starts, after the "too simple, redo it" pass. the sign on the wall is the chore list: "taking out the trash: nobody has claimed it".*

**so we decided.**
- the day became a commute plus work, and the commute became a race: limited sinks, limited breakfast, limited subway seats.
- tasks stopped being "press E". each one became a small minigame with steps.
- there are competitive moves (shoving, stealing a seat) and co-op ones (Case 10).

**and one thing got cut here: the shared bikes.** the street had bikes you could ride to the subway. I got on one and nothing changed. I couldn't even see myself on it. my message: "riding the bike does nothing, I can't see it either, so no bikes, just take the subway. and make the subway entrance look good, make the station realistic, New York subway style." if a feature doesn't change what the player sees or feels, it's just a button. so it went, and that "New York subway style" line is where Case 9 starts.

![Street scene](img/street.jpg)
*the street today. no bikes. you cross the road, dodge taxis, and walk down into the subway yourself.*

---

## Case 3: I asked for "an animation" and got a card

**what happened.** scenes were switching with a hard cut. one moment you're on the street, next moment you're in the office. I wrote: "between every scene change there should be an animation! tell people what happened and what to do next!"

**what it produced.** a card. a nice card, with an icon and three bullet points. it slid in between scenes. but a card.

**what that caused.** I was annoyed because I had typed the word animation. four minutes later (I checked the timestamps) I sent: "I know. you should have an *animation* that does the whole transition. keep the cards too. the animation has to set up the whole story background. it needs to be 3D animation."

so the AI's first answer was the cheapest thing that technically matches "tell people what happened". I meant *show*. that gap between what I typed and what I meant is on both of us.

**so we decided,** over the next several rounds:
1. cards stay (they're good for "what do I do next"). 3D cutscenes get added on top.
2. there has to be an opening that explains the game. first version: about 30 seconds of camera moves.
3. after the first group playtest (Case 6) I pushed again: the opening has to explain *everything*. what an intern even is, that people will be eliminated, how. and show characters, tell a story. make it longer if needed. it went to 84 seconds with actors: interns lining up, the director, people walking out with boxes.
4. if day two's cutscene is the same as day one's, don't play it again. only new scenes get a cutscene. (I got bored watching my own game. good sign players would too.)
5. everyone watches together and nobody can skip alone, because skipping gives you a head start and that's unfair to the people still watching.
6. the small line under the cutscene that said "cutscene playing, everyone has to finish watching" had to go. it read like a threat lol.
7. the washing up and breakfast should be real animations too: actually changing clothes, actually eating.

![Opening cutscene: interns lined up](img/intro-lineup.jpg)
*from the opening: "after 5 days we rank by KPI. only the top third get a real badge."*

![Cutscene: interns leaving with boxes](img/intro-boxes.jpg)
*"everyone else leaves that night carrying a box. no payout, no second chance." this shot did not exist until I complained that nobody understood the stakes.*

**why it mattered for this game.** I knew the rules because I made them. a new player doesn't. the cutscene is me handing my context to someone who has none. keep that sentence in mind for Case 12.

---

## Case 4: the first time two people actually played it

**what happened.** I asked for a link so someone else could join, and we played. it was the first time the game ran with more than one human in it. I sent back a numbered list. the important ones:

1. a player who got eliminated turned into a kind of "outsourced ghost" and was **stuck in the apartment**. couldn't leave. nothing to do.
2. on the subway, **once one person got on, nobody else could**.
3. scenes ended and jumped straight to the next one with nothing in between.
4. things in the warehouse were clipping through each other and the cutscene text was unreadable.

and twenty minutes later, a second list:

5. I grabbed a subway seat and **didn't actually sit down**.
6. **online play was really laggy on both sides.**
7. **time went too fast.** the workday ended before anyone finished anything.
8. the subway dropped you directly into the office. leaving the station and entering the building didn't exist.
9. the after work screen should be at night.
10. add background music and real ambient sound, go search the web for it.

**what that caused.** basically every one of these was invisible when I played alone, and invisible to the AI's tests. a seat that only one person can use, a train that locks after the first passenger, lag: you need two real connections to see any of it. and number 1 caused the single biggest design change in the game.

**so we decided:**

- **the ghost became the supervisor.** in the same message where I reported the stuck ghost, I asked: "can one player be Director Wang and supervise, or something?" that's where the supervisor role comes from. an eliminated player isn't out. they switch sides and spend the next day catching the interns who are still in. this was my idea and the AI built the rules for it.
- **people who board together ride together.** I asked that players who got on the same train be in one car, and players who didn't shouldn't appear in it. the AI turned that into a rule on the server (every train run is its own little group), which later made the whole subway system in Case 9 possible.
- **the missing middle got built.** exit the station, cross an avenue, go through a revolving door, swipe your badge, wait for the elevator. I asked for this on purpose: "to reflect the real pain points of going to work". the elevator being full is a feature.
- **lag.** the AI changed how movement works so that your own walking is handled on your own screen right away and the server only steps in for things that matter between players. [check: this is how I understand the fix. confirm before submitting.]
- **time.** I suggested ending a day when someone reaches a KPI target. over the following rounds the day got longer too: the commute limit went from 175 seconds to 240 and then 255, and the full day from 540 to 600. [check: whether the "first to reach the target" rule is in the final build.]

![Crossing the avenue to the office tower](img/plaza-crossing.jpg)
*the part between the subway and the office that did not exist in the first build. I asked for "a big road in front of the company, not a subway exit in the middle of nowhere".*

![Badge gates in the lobby](img/gate-open.jpg)
*the badge gates. sometimes your swipe fails. that's on purpose.*

**what happened to the supervisor idea later.** two rounds on I noticed the supervisor just *appeared* in the office with the role. no explanation. and when I tested alone at night, the game made me supervisor of an empty office. so: the supervisor now starts at home and commutes like everyone else, there's a short cutscene where they get recruited, and in solo the whole thing is skipped (if nobody is left to supervise, the run just ends). the agent that built it listed the rules it had made up on its own (supervisors don't take a sink or a breakfast from interns, they don't count against elevator capacity, cars can still knock them over) and flagged one as "a judgement call, say if you'd rather change it". I liked that it told me which decisions were its own.

![Recruitment cutscene](img/recruit.jpg)
*the recruitment cutscene. without it, players asked "wait, why am I the boss now".*

---

## Case 5: real sounds, picked by something that can't hear

**what happened.** I had asked for background music and real ambient sound. the first sound pass used generated ticks and hums. in the office there was a constant little clicking noise in the background and I had no idea what it was. my message: "there's a weird dot dot sound in the background, remove it." and: "use real sounds in real scenes. if there's a forklift, add a forklift sound."

**what it produced.** a sound agent removed every synthesized tick and hum, searched for real recordings (birds outside the apartment, a room of people working, traffic, a subway, a warehouse), checked that each one was public domain on its own source page, and wired them to the scenes. it even deleted one track it had used earlier because it turned out not to be a real recording.

**what that caused.** here's the line from its report that I keep thinking about: **"Not listened to."** it wrote that the volume levels were "first guesses" chosen from loudness measurements, because it has no way to hear the result. so I had a sound designer that can read a waveform and cannot listen. also the train noise started the instant you stepped onto the platform, before any train moved, which I only caught by standing there.

**so we decided.** the AI finds, licenses, cuts and places sounds. I do the listening. every volume and every "when does this start" is checked by ear, by me. the train sound now follows the train actually moving. this was my first clear example of "it can make the thing but it cannot experience the thing", and Case 12 is the same idea at full size.

![The warehouse](img/warehouse.jpg)
*the warehouse on away days, looking out of the forklift dock. the sound in here is a real recording, because I asked for "if there's a forklift, add a forklift sound".*

---

## Case 6: playtest day (what a group of new players needed)

**what happened.** I told the AI: "optimize the server, today I'm having everyone test the game." we played as a group. about an hour later I sent four requests. [check: add one sentence about who played and what they said. I only have my own messages from that day.]

**what that caused / what I saw:**
1. people had no idea who was winning. KPI was a private number.
2. people didn't understand the premise. what is an intern here, why does it matter, that some of them will be cut.
3. by day two everyone was sitting through cutscenes they'd already seen.
4. the room flow was backwards. the host clicked create, got dropped into the 3D world, watched the opening **alone**, and only then was there a room code. everyone else joined late and saw nothing.

**so we decided:**
1. a live KPI leaderboard on screen at all times (top left in the HUD picture above). in a game about being ranked, you should see the ranking.
2. the longer opening from Case 3.
3. repeated cutscenes are skipped.
4. the room exists before the game starts. you get a code first, people join, then everyone watches the opening together.

number 4 took two tries. when I next started the game, the host still got dropped into the 3D office to wander around while waiting. cute idea, the AI's own, and wrong: nobody could find the room code. I wrote: "didn't we change the flow already? there should be a lobby PAGE, not straight into exploring the world." and then I spelled the flow out step by step: lobby page → create room shows the code right away → others type the code and appear in the list → when everyone's there, press start. solo skips all of it.

![Room page with three players](img/room-page.jpg)
*the room page. one code, a list of who's in, a start button. boring on purpose.*

the lesson for me: when I described the flow as a feeling ("the room should come first") I got a creative interpretation. when I wrote it as numbered steps I got exactly that. for *flow* I should be literal. (for *mechanics* it's the opposite, see Case 10.)

---

## Case 7: the second computer saga (where the AI was wrong, and where it said no)

**what happened.** a week later I needed people outside my wifi to be able to play. I asked how to deploy to Vercel or Cloudflare.

**part one, hosting.** the AI explained that those services are fine for the web page, but the multiplayer server needs a machine that stays on, and it laid out options including paid ones. I asked which is best for about five players given my laptop might not handle it. then I shut the paid options down: "I need FREE! nothing else! get a run package ready, I might open it on another iMac."

*so:* it built a folder I can copy to another Mac, with one script that downloads what it needs and starts the game either for the local network or with a public link. my first attempt on the other machine didn't load, so I asked for "a simple file where I can just copy and paste commands into the terminal", and it wrote that.

**part two, where it was wrong.** I wanted a Mac mini to be the server. I plugged it into my laptop with a cable and asked the AI to connect to it. it scanned the network, found a device, and told me: that's your Mac mini, here's the address. I tried. failed. I sent "can't ssh!". a few messages later it checked again and corrected itself: the address it gave me belonged to an internal part of **my own laptop**. the cable wasn't carrying any data. it said clearly that the failed attempts were its mistake, not mine.

*what that caused:* about twenty minutes of me plugging and unplugging things and believing I was doing something wrong.

**part three, where it said no.** the Mac mini belongs to the school. I had forgotten the admin password, and remote login was locked by the school's management system. I asked what else I could do. the AI would not help me get around the admin lock, and told me not to reset or wipe the machine. annoying in the moment. also correct, it's not my computer.

*so:* we used what I could do legitimately. log in with my normal account, drop the zip on it, run it from there.

**part four, the public link.** the free tunnel service returned "status 429" on the school network (too many requests from that address). the AI gave me two other free tunnel services to try, and that got it online. my next message starts with "it works!" and then describes the bug in Case 8.

[missing: screenshot of your terminal from that day if you have one. I don't have a real one so I'm not faking it.]

**takeaway.** a confident answer about *my* hardware still needs checking, because the AI can only see what its commands print and it read that wrong. and the refusal was a useful reminder that "can the AI do it" and "should I be doing it" are different questions. [missing: one line in your own words on what you'd do differently next time.]

---

## Case 8: the room that showed up twice (the working episode)

**what I asked.** the full message, translated: "it works! but when I click create room I don't get into the player list. it jumps straight back to the very first page. so one host ends up with two."

that's it. no logs, no error text. I didn't have any.

**what it produced.** first thing I liked: it said straight up that it had no logs from that machine, so this was a guess. the guess, as a chain:
1. through the public tunnel, my connection dropped right after the server made the room, but before the reply got back to my browser.
2. the old code saw a dropped connection and sent me to the menu.
3. room number one was still sitting on the server with me "in" it.
4. I clicked create again. room number two.

it changed two things:
1. every "create" or "join" request now carries a **seat key**. if the same request arrives twice, the server goes "oh it's you again" and gives back the same seat.
2. the browser sends a tiny **keep-alive** message every 4 seconds, because some tunnels swallow the built-in one and the server decides you left.

**what I did next and why.** I put the new build on the second computer and tried again with real people. [missing: one sentence, did it actually fix it when you retested?] I went with this fix because the story matched what I saw with my own eyes, and because it was honest that it couldn't confirm it from its side. that told me "the real test is yours". fair.

**why I picked this as the one that worked.** short loop. I described a symptom in plain words. it gave me a cause I could follow step by step, a fix small enough to explain to someone else, and a clear line between what it knew and what it guessed. compare with Case 10, where the same afternoon it took three rounds to carry a box.

![Home page in English](img/menu-en.jpg)
*same home page, English mode. I asked for the switch in the same week because the people joining through the public link don't all read Chinese.*

---

## Case 9: the subway, or how "press E to ride" became a transit system

if I count messages, the subway got more complaints than anything else. it shows how a feature grows when the person asking keeps playing it.

**where it started.** you walked up to a subway entrance, pressed E, and you were "on the train". you arrived a few seconds later.

**the chain, round by round:**

| what happened when I played | what I said | what we did |
|---|---|---|
| the station felt like a closet | "I need to see the platform on the other side! and the platform has to be at least 3 times longer" | far platform built, platform tripled |
| I squeezed on and the train left that same second | "after squeezing on you have to WAIT for departure!" | the train sits with doors open, a line on screen counts down to departure, and the engine noise only starts when it rolls |
| I came down into the station and couldn't see where I came from | "I should see the stairs I came down. and why is the ticket side empty?" | stairs and a fare area added |
| waiting was dead time | "it'd be best to see a train on the opposite track while waiting" then, three minutes later, "add sound" | trains run on the far track, with their own sounds |
| it still began with a button | "let me walk straight into the station. don't use press E. if the player can do it themselves, don't skip it with one key" | you walk down the stairs, across the platform and through the train door. no button anywhere |
| the ride was one hop | "make it like the R and the N: same line, then they split to different places. several stops so people have to watch for theirs. or an express that skips your stop" | a line with seven stations, a fork, and four kinds of train |
| trains were flying through the warehouse | "there should NOT be trains flying around in the warehouse right now" | each area only draws its own vehicles |
| I jumped on the stairs and my head went through the ceiling | "jumping in the subway clips!" | jump height is capped by the ceiling above you |
| I took the wrong train, got off, and the station outside the window wasn't the one I stepped onto | "looking out from the car and standing outside are completely different scenes" | the view from inside the car is now the real station, the same objects, and the doors line up |

![Subway entrance on the street](img/subway-stairs-street.jpg)
*the entrance on the street. no button. you walk down and you're in.*

![Subway platform](img/subway-platform.jpg)
*the platform after "three times longer" and "I want to see the other side". the board tells you which train is coming. a human has to read it and panic.*

**what the final system is.** seven stations. a local that stops everywhere. a train that looks right but branches off to the wrong end of the line. an express. and an express that runs straight through the office stop without opening its doors. a clean ride is three stops. get on the branch train and you lose most of your morning.

![Inside the subway car](img/subway-car.jpg)
*inside the car. what you see out the window is the real station you were just standing in.*

**the flying trains.** keeping this in because it's funny and it shows something. the warehouse and the subway tunnel sit at overlapping coordinates in the game world, so tunnel trains were being drawn passing through the warehouse shelves. the code was "correct". every test passed. you only know it's wrong if you're standing in a warehouse watching a train go through a shelf.

**so what did we decide, big picture.** nobody would plan this system up front for a class project. it came from me reacting to each build, and the AI is fast enough that "play, complain, play again" works as a design method. the cost: the subway rebuild forced the commute time limit up (Case 4) and broke the stairs alignment twice. every round can break something that used to be fine. that's the next two cases.

---

## Case 10: the shuttle and the box (the rejection. twice.)

this is the one I'm lowkey most proud of, because it took three tries and the final rule is basically a sentence I typed while annoyed.

**what happened first: the shuttle.** on away days everyone goes down to the street and rides a van to the warehouse. I had asked for a player to be the driver. the first version of "driving" was a timed trip where the driver pressed the right keys at the right moments. I wrote: "give the shuttle more to do. passengers should be able to do something too. and driving shouldn't just be pressing keys until it's over. make it real driving, really drive to the warehouse, park, get out. and maybe they carry the freight in together."

*so:* the AI built an actual route through the city with turns you can miss, a parking bay at the warehouse, and jobs for passengers (one reads the directions, others hold on).

*what that caused:* I drove it. my feedback, word for word: "driving is really laggy now, the frame rate is low, the handling is awful."

*so:* a second pass. my own screen now reacts to the steering immediately, without waiting for the server. the van straightens itself when you let go of the wheel, and scraping a curb slides you along it where before it stopped you dead. the agent's report says the van can now follow a corner "with only W held", which tells you how forgiving it had to become before a human could enjoy it.

![Inside the shuttle van](img/van-cabin.jpg)
*driver's view. this picture exists because of the complaint "the driver can't see out the front".*

**then: the box.** in the same message I asked for two players to carry freight together, and I said: add "key presses or some other kind of balance thing" to make it fun.

**version 1, the AI's design.** a balance minigame. both players get a bar. you press keys in rhythm to keep the crate level while walking. tip too long and it drops.

**why I threw it out.** played it with a friend and we could not figure out what we were supposed to do. each of us was staring at our own little bar with no idea what the other was doing. on top of that the two of us saw *different* progress for the same crate, which is a real bug, not a taste thing. my message: "I can't work out how to play the box carrying AT ALL! it needs to be simpler, with something moving on screen that shows how to carry. no balancing. two people just carry it and walk. if one walks and the other doesn't, the box doesn't move."

**version 2.** the crate moved only when both players pushed in roughly the same direction, with an on-screen guide.

**why I threw that out too.** "carrying is laggy. you don't need the same direction. being able to walk together is enough. only, if the other one isn't walking, that limits how far you can go."

**version 3, kept.** that last sentence is the rule now. the two carriers are tied together like the two ends of a short pole. everyone walks however they want. but if your partner stands still, you can only swing around them like a door on a hinge. I explain it step by step near the end.

![Warehouse yard with a crate](img/yard.jpg)
*the yard where the shuttle parks. that crate on the yellow lines is what two people carry inside.*

**what was wrong with it for THIS game.** version 1 was not the AI being dumb. I asked for "a balance mechanic" and I got a balance mechanic. my request was wrong. this is a party game. people are yelling and laughing. a rule that takes more than two seconds to read is a broken rule, and a private bar that only I can see takes the "together" out of carrying something together. version 3 came from me describing what it should feel like when my friend stops walking.

so, opposite of Case 6: for *flow*, be literal. for *mechanics*, describe the feeling and don't name the mechanic.

---

## Case 11: "every scene has to match"

**what happened.** by this point four or five agents had each built or rebuilt one place. each place was fine alone. the seams were wrong. from one long message of mine:

- the elevators on the ground floor and upstairs don't match. one has three, the other has two, and the positions make no physical sense.
- the elevator pushes me out automatically. I want to have to get out on the right floor myself. and the doors need to stay open longer.
- the stairs from the street into the subway don't line up at all.
- at a red light every car on the road freezes. only the ones before the line should stop. the ones already through should keep going.
- the crosswalk outside the subway was rotated the wrong way and a bus was driving backwards (that was from an earlier round, same family of bug).
- the street you see from the warehouse doesn't look like the same city as the street you walk on.

and then, with three exclamation marks in the original: "all scenes have to stay consistent, no mistakes!"

**what that caused.** I realized why it kept happening. each agent gets a brief about its own room and does a good job on that room. none of them is holding the whole building. the ground floor lobby was built by one, the office floor by another, weeks apart, and both of them "added elevators".

**so we decided.** the AI stopped fixing these one by one and made shared pieces:
- **one elevator bank** used on every floor. two cars, same order, same door size, same panel. car 1 downstairs is car 1 upstairs.
- **one elevator timetable.** each car runs a fixed loop of floors, doors stay open four seconds, and nothing is automatic. you cross the doorway yourself. miss your floor and you ride the loop again.
- **one street kit** (buildings, lights, signs) used by every outdoor scene, including what you see out of the warehouse.
- **one traffic light rule**: stop before the line, never after it.

![Elevator bank](img/lift-bank.jpg)
*the elevator bank in the lobby. same two cars on every floor now.*

I asked for "consistent". the AI worked out that consistent means "built from the same piece". that was the right move and I wouldn't have known to ask for it in those words.

**my judgment.** this is where AI help was weakest for a game, at least the way I used it. the tool for catching it was not clever at all: walk the entire commute, bed to desk, on every build. that's my job and I don't think it can be handed off yet.

---

## Case 12: "all tests pass" vs an actual human holding the keyboard

this is my main takeaway from the whole project, and by now you've seen it building up in almost every case.

every agent report ended with something like "typecheck clean, all tests green". the number went 81, 130, 145, 260, 300. for a while I read that as "done". it isn't. the AI tested its work two ways: unit tests on the rules, and a headless browser that a script drives around and screenshots. that's great at catching crashes. it told me almost nothing about whether the game was *playable*. a real person playing was way more direct. three reasons, each with receipts from above:

**1. feel.** an agent can't feel anything.
- the shuttle passed every test and one report called smoothness "covered by tests", in the same report that admitted its test browser only ran at a few frames per second. I drove it for ten seconds and called the handling awful (Case 10).
- the sound agent picked every volume without being able to listen and wrote "Not listened to" (Case 5).
- carrying the crate was "laggy". there is no test for laggy.

**2. speed.** a scripted bot walked the entire commute and reached the office with 70 seconds to spare. cool number. means nothing for a human. the bot never hesitates. it never stops to read a sign, never waits at a light because it's unsure, never gets on the wrong train. a timing that's totally fine for an agent can be really hard for a person. my very first multiplayer session ended with "time is too fast, the workday was over before anyone finished anything" (Case 4), and no test had said a word.

**3. context.** the agent that tests a feature just built that feature. it knows everything. a real player walks in knowing nothing and is honestly kind of lost for the first minute. that gap is exactly where the problems no test reported came from:

- nobody knew how much time was left → big countdown under the clock
- the "count the boxes" task in the warehouse confused people, zero hints → tasks show step by step what to do
- cutscene text went by too fast to read → longer, bigger captions
- nobody understood what an intern was or that people get cut → the 84 second opening (Case 3)
- nobody could find the room code (Case 6)
- the mouse cursor sometimes vanished on the home page and only came back with Esc → the game now grabs the mouse only while you're actually playing
- the director wandered off while I was getting his signature → he stands still and faces you until it's signed

none of those are crashes. every one of them makes a new player quit.

**bonus receipt, from the day I wrote this.** while taking screenshots for this reflection, I noticed the big countdown box in the HUD was basically empty. just a thin line. its style name clashed with another element's and it had been squashed flat. the test for it was green, because the test checks that the *text* exists, not that a human can *see* it. one look at the screen caught what 300 tests did not. it's fixed, and it's in the HUD picture near the top.

**to be fair to the AI.** it never hid this. the reports I got were honest in a way I didn't appreciate at first. real lines from them: "Nothing was checked in a browser", "The gate was only checked through a preview hook and unit tests, never in a live multiplayer session", "the walk-out gameplay, HUD and name tags were only checked by tests or not at all". the information was there. I just had to learn to read the bottom of the report before the top.

**so what I changed about how I work:**
- "tests pass" stopped meaning "done"
- I read the "not verified" part of every report first, and that list became my playtest checklist
- I played every build myself, start to finish, before believing anything
- for anything about feel, speed or first impressions, a human goes first and the tests come after
- and being upfront: some things in the current build are STILL only checked by scripts and not by real people in a full room. getting out of the elevator on the right floor, taking the wrong train on purpose, two real players carrying a crate. [missing: update after the next real playtest]

---

## a side note: what working with parallel agents actually cost

since "tools and roles" is a required part, here's the unglamorous side of the sub-agents.

**what happened.** one of my messages had eleven separate problems in six different places (train departure, crosswalk, bus direction, shuttle, driver view, badge gates, elevator doors, mirror, breakfast camera, subway stairs, ticket area). the AI split that across agents working at the same time.

**what that caused.**
- waiting with no view inside. my next messages were "is it fixed? why is it taking so long" and later "still not done? is it frozen?"
- twice the agents hit usage limits in the middle and had to be restarted.
- agents stepping on each other. reports kept saying things like "typecheck is not clean, 3 errors, none in my files" because another agent was halfway through the same code. and once, the countdown I'd asked for was written and then overwritten by a different agent editing the same file. nobody noticed until I didn't see it on screen.

**so we decided.** bigger features got their own separate files so agents wouldn't collide (the countdown came back as its own small module), each agent got told which files were off limits, and each report had to end with what was verified and what wasn't.

my take: parallel agents are a real speedup and a real coordination problem, exactly like a group project. somebody has to be the one who looks at the whole thing. that was me.

---

## small rules that were mine, not the AI's

- **free only.** no paid hosting. this shaped everything in Case 7.
- **real sounds.** recorded, free to use, no synth beeps (Case 5).
- **reflect real annoyances.** the full elevator, the failed badge swipe, the one bathroom. those are the jokes. I asked for them by name.
- **if the player can do it themselves, don't skip it with a key.** that's why you walk into the subway and out of the elevator.
- **an English switch on the home page.** the AI added a translation layer plus a test that scans the code for any Chinese text with no English version, which is smarter than what I asked for.
- **one punctuation mark is banned from every screen.** the little centered dot the AI kept using as a separator. I told it never to use it anywhere. funny detail: its first attempt to remove them was a script that crashed on an image file and damaged some text along the way, so it had to restore those files and redo it more carefully. even "delete this one character" took two tries.
- **boring beats cute** when people can't find the room code (Case 6).

---

## one part I can explain: the crate link rule

*[note to self: rewrite this in my own words before submitting. the mechanics below are right, the phrasing needs to be mine.]*

ok so imagine you and a friend are carrying a couch.

1. **you each press E once** next to the crate. first person waits, second person presses, crate goes up.
2. **you each walk with your own keys.** a bit slower than normal because, you know, crate.
3. **you two are linked.** the server won't let you get more than about 2.3 meters apart. picture each of you holding one end of a short pole.
4. **the crate is drawn at the midpoint** between you.
5. so if my partner stands still, **I can only walk in a circle around them.** the midpoint barely moves. for the crate to actually go somewhere, both of us have to walk.
6. when the midpoint gets close to the glowing bay, the crate **drops in by itself** and we both get paid.
7. press X to put it down. no penalty.

**why the server decides this and not my browser.** both players have to agree on where the crate is. if each browser worked it out alone, you'd get what version 1 had: two people looking at two different progress bars. so the server keeps the one true position and sends the same number to both of us.

**why there's no bar and no timing.** the rule is physical. you get it the first time your friend stops walking and you feel yourself getting yanked back. nobody has to read anything.

**how I'd explain why it's fun.** it turns "please walk" into something you yell at your friend. that's the whole game in one mechanic.

---

## the map

open `ai-collaboration-map.html` in a browser. it's a timeline of the twelve cases above with the same numbers and screenshots. each card has three rows: what I asked or saw, what the AI made, what I decided. Case 8 is marked as the working episode and Case 10 as the rejection.

---

## how AI helped with this reflection

yes, AI helped here too. I used Claude Code. it pulled every message I sent out of our project chat log (with timestamps), listed the real episodes, suggested the case by case structure, wrote the English draft including translating my Chinese messages for the quotes, took the game screenshots with a script, and built the map page. the take in Case 12 (agent testing vs a real human) is mine. I said it in Chinese and it organized the wording and matched it to examples from the log. the casual tone was my call. so was sending the draft back three times for being too short and for not showing cause and effect. [update this note after revising so it matches what I actually changed.]

---

## still thin or missing before I submit

- [missing] name, NetID, solo or team and who did what
- [missing] any AI tools besides Claude Code
- [missing] Case 6: who was at the group playtest and what they actually said
- [missing] Case 7: a real terminal screenshot if I have one, plus my own one line takeaway
- [missing] Case 8: did the retest on the second computer confirm the fix?
- [missing] Case 12: results of a real playtest for the things only scripts have tested so far
- [missing] a screenshot of two players actually carrying the crate. the one in Case 10 only shows the yard. needs two people in a real session
- [check] Case 4: my description of the lag fix, and whether "day ends when someone hits the KPI target" is in the final build
- [check] the quotes are translations of my Chinese messages. make sure each one still sounds like what I meant
- [check] the numbers: 2.3 m, 70 seconds, 4 seconds, 84 seconds, about 30 seconds, 81 and 300 tests, seven stations, 175 / 240 / 255 seconds, 540 / 600 seconds, eleven problems in one message, roughly sixty messages
- [thin] every "so we decided" is reconstructed from the chat log. add one sentence each in my own voice on why it mattered for THIS game
- [thin] "one part I can explain" has to be rewritten by me. say it out loud first
