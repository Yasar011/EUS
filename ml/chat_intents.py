"""What Eudaemon customers ask, by intent: English and Hinglish, the way people
type on WhatsApp. Written for Eos; each line is one example. The trainer adds
variations (greetings, order numbers, typos) and general questions from
CLINC150 (CC BY 3.0) so that anything off-topic goes to a person."""

INTENTS = {
    "greeting": """hi
hello
hey there
good morning
good evening
hi eudaemon
namaste
hello ji
hii
hey
good afternoon team
hi is anyone there""",
    "thanks": """thank you
thanks a lot
thanks
thank u so much
great thanks
ok thanks
shukriya
dhanyavaad
much appreciated
perfect thank you
thx
that helps thanks""",
    "bye": """bye
goodbye
see you
talk later
ok bye
take care
see you at the fitting
have a good day""",
    "yes": """yes
yes please
yeah
sure
ok
haan
haan ji
correct
that works
go ahead""",
    "no": """no
no thanks
nahi
not now
nope
no need
that is all
nothing else""",
    "order_status": """where is my order
what is the status of my shirt
how is my jacket coming along
any update on my order
has my trouser been stitched
is my shirt ready
mera shirt kahan tak pahuncha
order ka status kya hai
kya mera order ban gaya
what stage is my suit at
has the cutting started
is my order in production
any news on my blazer
track my order
can you check my order
is it done yet
how far along is my garment
update please on the jacket
what is happening with my order
koi update hai""",
    "ready_date": """when will my shirt be ready
when can i collect my jacket
when will it be delivered
what is the delivery date
by when will i get my trouser
kab tak ready hoga
mera order kab milega
delivery kab hogi
how many days more
will it be ready by saturday
is it on time
will i get it before the wedding
expected date for my order
when should i come to pick it up
how long will it take now
date of delivery please""",
    "rush": """i need it urgently
can you make it faster
i need it by tomorrow
please expedite my order
can you deliver early
urgent hai jaldi chahiye
mujhe kal tak chahiye
wedding is this friday can you hurry
can i get it two days earlier
is express possible
i am travelling can you finish sooner
please speed it up""",
    "fitting_book": """i want to book a fitting
can i come for a trial
when is my fitting
book a trial fitting
schedule my fitting please
fitting kab hai
trial ke liye kab aau
can i come in for measurements
i would like a trial on saturday
is there a slot for fitting tomorrow
what time is my trial""",
    "fitting_change": """can i move my fitting
reschedule my trial
i cannot come for the fitting tomorrow
change the fitting date
fitting cancel karna hai
can we shift the trial to sunday
i will be late for my fitting
postpone my fitting
another time for the trial please""",
    "alteration": """the shirt is tight
sleeves are too long
the trouser waist is loose
need an alteration
jacket feels tight on the shoulders
can you shorten the length
it does not fit well
pant ki length kam karni hai
fitting theek nahi hai
the collar is uncomfortable
can you let out the waist
alteration chahiye
the fit is not right""",
    "balance": """how much do i still owe
what is my balance
how much is pending
remaining amount
kitna payment baaki hai
balance kitna hai
how much do i need to pay on delivery
did you receive my advance
what is the total amount
amount due please""",
    "payment_method": """how can i pay
do you take upi
can i pay by card
send me the payment link
can i pay online
gpay number
cash on delivery possible
payment kaise karu
can i pay in installments""",
    "price": """how much is a shirt
price of a jacket
what does a trouser cost
how much for a suit
rate kya hai shirt ka
starting price please
what are your prices
cost of a custom shirt
how much for a linen shirt
price list
is the monogram extra""",
    "fabric": """what fabrics do you have
do you have linen
which fabric is best for summer
can i see wool options
kaunsa kapda hai
cotton available hai
do you have flannel
fabric options for a jacket
is the oxford cloth in stock
show me colours available""",
    "delivery_pickup": """can you deliver to my home
do you do home delivery
i will pick it up
can someone else collect it
send it to my office
courier possible
ghar pe bhej doge
can i change to delivery
is delivery free""",
    "studio_hours": """what time are you open
are you open on sunday
studio timings
when do you close
kitne baje khulta hai
are you open today
working hours please
holiday on christmas""",
    "change_order": """can i change the collar
i want to change the colour
change my measurements
add a monogram
can i switch to a slim fit
change the buttons
design change karna hai
can i add a pocket
i want a different fabric""",
    "cancel_order": """cancel my order
i want to cancel
please cancel the jacket
order cancel karo
can i get a refund
i do not want it anymore
stop the order""",
    "complaint": """i am not happy
this is very bad service
the stitching is poor
you are always late
very disappointed
bahut late ho gaya
quality kharab hai
nobody replied to me
i want to complain
this is unacceptable""",
    "human": """can i talk to a person
call me please
i want to speak to someone
connect me to the manager
real person please
kisi se baat karao
please call back
can manik call me
talk to the tailor""",
    "bot": """are you a bot
is this automatic
am i talking to a machine
are you human
kya aap robot ho""",
}

# CLINC150 intents that mean the same as ours; every other CLINC intent is off-topic.
CLINC_MAP = {"greeting": "greeting", "thank_you": "thanks", "goodbye": "bye", "yes": "yes", "no": "no", "are_you_a_bot": "bot", "order_status": "order_status"}

# More ways of asking, added after the first test showed new wordings were missed.
MORE = {
    "greeting": "good day\nhello there\nhey team\nhi good morning\nnamaskar\nhello sir\nhowdy\nyo",
    "thanks": "thank you so much\nthanks for the update\nmany thanks\ncheers\nthanks a ton\nthank you sir\nlovely thanks\ngot it thanks",
    "bye": "have a nice day\nbye bye\ngood night\ncatch you later\nalright bye\nchalo bye\nsee you soon\nthat is it bye",
    "yes": "yes that is right\nyup\nabsolutely\nok sure\nhaan theek hai\nfine\nalright\nsounds good\nyes do it\nok done",
    "no": "no that is fine\nnot really\nno thank you\nnahi chahiye\nno not needed\nskip it\nno its ok\nleave it",
    "order_status": "how far along is my garment\nwhere are you with my order\nhas tailoring started\nstatus update please\nis my shirt stitched yet\nhow is the work going\nis the fabric cut\nany progress on my jacket\nis my order finished\nwhere is it now\nkahan tak hua\nkaam kitna hua\nhas it passed quality check\nis it with the tailor",
    "ready_date": "when should i come to pick it up\nwhat day can i collect\nwhen do i get my jacket\nwhen will it be finished\nexpected ready date\nwhich date should i come\nwill it be done this week\nhow soon will it be ready\nkab aau lene\nkitne din aur lagenge\nwhen is it due\nis it still on for friday\nwill it be late",
    "rush": "wedding is this friday can you hurry\ni am travelling can you finish sooner\ncan you rush it\nneed it before monday\nplease prioritise my order\ncan it be done quicker\njaldi kar do please\nis a faster delivery possible\nmy flight is on thursday\ni need it earlier than promised\nurgent requirement\ncan you make it in three days",
    "fitting_book": "schedule my fitting please\nfitting kab hai\nwhen can i come for the trial\nbook me a fitting slot\ni want to try it on\nwhen is the trial\nset up a fitting\ncan i come and try the jacket\nnext fitting date\nis my trial booked\ntrial appointment please\ndo i need a fitting",
    "fitting_change": "i need to move my appointment\ncan i come another day for the trial\nreschedule please\nfitting ka time change karo\ni am busy on the fitting day\ncan we do the fitting later\nmove my trial to next week\ni missed my fitting\nchange my appointment time",
    "alteration": "the trouser waist is loose\ncan you let out the waist\nshoulders are too wide\nthe jacket is too long\nsleeve needs shortening\nchest is tight\nthe hem is uneven\nfit is too slim\nloose at the back\nneeds adjustment\nthoda tight hai\nlambai zyada hai\ncan you take it in\nit is baggy\nthe length is wrong",
    "balance": "how much do i still owe\nkitna payment baaki hai\nhow much is left to pay\nwhat do i owe you\nbalance due\noutstanding amount\npending payment\nhow much more to pay\nbaki paisa kitna\ntotal bill please\nhow much did i pay already",
    "payment_method": "gpay number\nupi id please\nphonepe works\ncan i do bank transfer\naccount details for payment\ncredit card accepted\ndo you take cash\npayment options\npay via paytm\nqr code for payment\nhow to send money",
    "price": "price for a tailored shirt\nhow much do you charge\nwhat is the cost\nkitne ka hai\nprice of trousers\njacket rate\nhow expensive is a suit\nbudget for a shirt\ncharges for stitching\nwhat would a blazer cost\nprice range",
    "fabric": "do you have flannel\nany silk options\nwhat material is it\nfabric for a wedding jacket\nlinen colours\nwool blend available\nwhich cloth for office shirts\ndenim available\nkya linen milega\nshow fabric swatches\nbreathable fabric for summer",
    "delivery_pickup": "i will pick it up\ncan i collect from the studio\ndeliver to my address\nwhere do i collect\nhome delivery possible\nmy brother will collect\nsend by courier\npickup or delivery\nleave it at reception\nship it to delhi\ndeliver to bangalore",
    "studio_hours": "when are you open\nopening hours\nare you closed today\nsunday open hai kya\nwhat are the shop hours\nlast time to visit\nare you open tomorrow\ntimings please\nis the studio open on holidays",
    "change_order": "can i change the design\nmodify my order\nupdate my measurements\nchange to a button down collar\nswap the fabric\ncan i alter the style before stitching\nnaap badalna hai\nchange the lapel\nadd my initials\nmake it slim instead",
    "cancel_order": "stop the order\ni changed my mind cancel it\nplease do not make it\nrefund my advance\ncancel karna hai\ncan i cancel and get money back\ni no longer need the jacket\nhalt my order\nwithdraw my order",
    "complaint": "very disappointed\nthis is very bad service\nterrible experience\ni am upset\nworst service\nthe shirt came damaged\nnot what i ordered\nyou messed up my order\nbahut bura laga\nnot satisfied at all\nthis is the third delay\nthe fabric is wrong",
    "human": "talk to the tailor\ncall me back\nput me through to staff\ni need a human\ncan someone ring me\nspeak to customer care\nphone number of the studio\nagent please\nmanager se baat karni hai\ncan the merchandiser call",
    "bot": "am i talking to a machine\nis this a chatbot\nare you a real person\nis this ai\nwho is replying\nbot ho kya",
}
for k, v in MORE.items():
    INTENTS[k] = INTENTS[k] + "\n" + v

# Words that mean the same thing here, so a new wording still finds its intent.
# A word matches when it starts with one of these (so "tighten" matches "tight").
LEXICON = {
    "fit": "tight loose long short baggy fit fitting waist sleeve shoulder length hem chest collar alter adjust slim wide narrow lambai tight dhila uncomfortable shorten lengthen",
    "negative": "disappoint upset bad worst terrible poor unhappy angry annoy unacceptable damaged wrong pathetic kharab bura horrible complain mess frustrat useless rude",
    "money": "owe balance pending due amount paid pay payment bill outstanding baki paisa rupee rs money advance total refund",
    "method": "upi gpay phonepe paytm card cash transfer bank qr account link netbanking",
    "price": "price cost charge rate expensive cheap budget kitne fee",
    "urgent": "urgent hurry rush quick fast faster sooner earlier asap jaldi express priorit tomorrow kal immediately",
    "when": "when date day days kab ready finish done complete collect time week soon",
    "where": "where status progress update stage track kahan hua tailor stitched cut started",
    "fitting": "fitting trial appointment slot try measure",
    "move": "reschedule move shift postpone change later another busy miss cancel",
    "deliver": "deliver delivery courier ship home address pick collect pickup send office reception",
    "open": "open close closed timing hours sunday holiday khulta visit",
    "cloth": "fabric cloth material linen cotton wool flannel silk denim oxford twill swatch colour color kapda",
    "design": "design style collar lapel button pocket monogram initial modify swap",
    "stop": "cancel stop halt withdraw refund nahi",
    "person": "person human someone manager staff agent call ring phone speak talk merchandiser",
    "machine": "bot robot machine automatic ai chatbot",
}
