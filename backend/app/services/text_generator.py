import random
import re
from typing import List, Optional

COMMON_WORDS = [
    "speed", "track", "light", "drift", "focus", "drive", "pulse", "steel", "rhythm", "boost",
    "night", "curve", "coast", "spark", "shift", "frame", "glass", "ghost", "metal", "storm",
    "solar", "vapor", "power", "pilot", "climb", "flash", "sharp", "fluid", "grace", "craft",
    "motor", "orbit", "ridge", "flame", "cloud", "chase", "glide", "clean", "prime", "brake",
    "mango", "orange", "apple", "river", "ocean", "green", "music", "train", "smile", "paper",
]

HARD_VOCAB = [
    "mountain", "elephant", "keyboard", "database", "pipeline", "security", "network",
    "workflow", "schedule", "template", "storage", "monitor", "service", "browser",
    "analytics", "framework", "developer", "container", "algorithm", "function",
]

# Simple, friendly plain-text definitions covering every requested tech + related stacks
# Zero hyphens, zero symbols, zero numbers — pure easy-to-type English words!
TECH_DEFINITIONS = [
    # Languages and Frameworks
    "Python is a simple and readable programming language used to build websites automation tools data pipelines and smart apps",
    "Django is a complete Python web framework that gives you login systems database tools and an admin panel out of the box",
    "Django REST Framework helps Python developers turn Django models into clean web APIs with easy data checks",
    "FastAPI is a fast modern Python framework that checks input data automatically and creates helpful API pages for you",
    "Flask is a small Python web framework that keeps things simple and lets you add only the tools your project needs",
    "Celery runs slow background tasks like sending emails or resizing photos so your web app stays quick for users",
    "NodeJS lets you run JavaScript on a server so the same language powers both the website and the backend",
    "TypeScript adds clear type labels to JavaScript so you catch silly mistakes before your code ever runs",
    "JavaScript is the main language of web browsers that makes buttons menus animations and live updates come alive",
    "ReactJS builds user interfaces out of small reusable pieces so large web pages stay clean and quick to update",
    "NextJS builds on React to load pages faster on the server and keep routes neat and simple",
    "VueJS is a friendly frontend framework that connects your data straight to the page with minimal setup",
    "React Native lets teams build phone apps for both Android and iPhone from one shared React codebase",
    "GraphQL lets a web app ask the server for the exact fields it needs in one single clean request",
    "Tailwind CSS gives you small styling classes so you can design clean pages right inside your code",
    "SQLAlchemy connects Python code to databases using clean objects instead of long hand written queries",

    # AI Tools and Technologies
    "Generative AI learns patterns from huge amounts of data so it can write text draw pictures and answer questions",
    "Large language models predict the next helpful word using deep neural networks to chat summarize and write code",
    "The OpenAI API lets your app send prompts over the web and receive smart replies code or images back",
    "Hugging Face is an open community where developers share free trained models datasets and easy AI libraries",
    "LangChain connects language models with memory files and tools so teams can build smart multi step assistants",
    "Prompt engineering is the skill of writing clear instructions so AI models give accurate and useful answers",
    "Natural language processing helps computers read understand translate and summarize everyday human sentences",
    "Retrieval augmented generation searches your private documents first so AI answers stay accurate and up to date",
    "Vector databases store number lists that represent meaning so apps can find similar text or photos very fast",
    "PyTorch is a popular library for training neural networks with clear Python code and fast graphics card support",
    "MLflow tracks machine learning experiments metrics and saved models so teams always know what worked best",

    # Data Engineering and ETL
    "Apache Spark splits huge data jobs across many computers so teams can clean and analyze files much faster",
    "PySpark lets you run powerful Spark data jobs using simple Python code on large cloud clusters",
    "Databricks brings Spark notebooks data tables and machine learning together inside one shared workspace",
    "Apache Airflow schedules data tasks on a clear timeline and retries failed jobs automatically with alerts",
    "AWS Glue scans your cloud files and runs managed data cleaning jobs without setting up any servers",
    "An ETL pipeline pulls raw data from apps cleans out errors and loads neat tables into a warehouse",
    "An ELT workflow loads raw data into cloud storage first and then cleans it using fast database queries",
    "Apache Kafka moves live streams of events between apps quickly so nothing gets lost during traffic spikes",
    "Batch processing collects large groups of records and updates them together on a steady daily schedule",
    "Data transformation converts messy dates names and numbers into one clean format that everyone can trust",
    "Delta Lake adds safe transactions and version history on top of simple cloud storage files",

    # Data Analysis and Warehousing
    "Pandas helps you open filter group and clean spreadsheet style tables right inside Python code",
    "NumPy stores large grids of numbers in memory so math runs much faster than normal Python loops",
    "Polars is a super fast Python table tool designed to use every core of your computer cleanly",
    "Snowflake keeps cloud storage and computing separate so teams can grow reporting power only when needed",
    "BigQuery lets companies run fast SQL questions over huge datasets without managing a single server",
    "Data warehousing saves clean history from many apps in one place for clear charts and business reports",
    "SQL is the classic language used to search filter join and update rows inside structured databases",

    # Databases
    "PostgreSQL is a trusted open source database known for strong safety rules and rich modern features",
    "MySQL is a popular fast database used behind millions of websites online stores and mobile apps",
    "SQLite saves an entire database inside one small file making it great for local tools and quick prototypes",
    "MongoDB stores flexible documents shaped like simple maps so growing apps can change fields easily",
    "DynamoDB is a managed cloud key value database built for quick steady replies even at huge traffic",
    "Elasticsearch indexes logs and articles so search boxes return matching results in just a few milliseconds",

    # DevOps and Cloud
    "Docker packs an app with everything it needs into one box so it runs the same on every laptop",
    "Kubernetes runs groups of Docker containers automatically restarting crashed apps and adding copies under heavy load",
    "Microservices split one giant app into small independent services that teams can update and scale separately",
    "Continuous integration builds and tests every code change automatically so bugs get caught right away",
    "Jenkins is a classic automation server that runs build test and deploy steps whenever developers push code",
    "GitHub Actions runs helpful checks tests and cloud deploys directly inside your code repository",
    "Terraform describes cloud servers networks and databases in simple text files so setups stay repeatable",
    "Ansible configures many servers at once using clear step by step recipes with no extra agents needed",
    "ArgoCD watches your code repository and keeps live cloud apps matching your approved setup automatically",
    "AWS EC Two gives you flexible virtual servers in the cloud that you can start resize or stop anytime",
    "AWS ECS runs and scales Docker containers across the cloud without heavy manual cluster work",
    "AWS Lambda runs small pieces of code only when events arrive so you pay just for actual run time",
    "AWS Simple Storage stores images backups logs and documents safely in the cloud at virtually any size",
    "AWS RDS looks after databases like MySQL and Postgres with daily backups and automatic updates",
    "AWS Route Fifty Three connects domain names to your servers and checks that every site stays healthy",
    "AWS IAM controls who can open edit or delete cloud services using clear roles and safe rules",
    "AWS CloudWatch gathers server logs and speed charts so teams spot problems early and set alarms",
    "AWS Bedrock gives apps easy private access to strong language models without managing graphics servers",
    "AWS SNS sends instant alerts and messages to emails phones or other cloud services at once",
    "AWS SQS holds messages safely in a cloud queue so busy workers process tasks one by one",
    "Azure is Microsoft cloud platform offering servers databases identity tools and smart AI services",
    "Google Cloud runs apps on fast global networks with strong tools for Kubernetes data and AI",
    "Digital Ocean gives developers simple cloud servers and managed databases with clear monthly pricing",
    "Heroku lets small teams publish web apps straight from Git without worrying about server setup",
    "Nginx stands in front of web apps to share traffic safely and serve static files very quickly",
    "Helm bundles complex Kubernetes setups into simple reusable packages that teams install with one command",

    # Scraping and Automation
    "BeautifulSoup reads raw web page HTML and lets Python scripts pull out titles prices and links cleanly",
    "Selenium opens a real web browser automatically to click buttons fill forms and test websites like a human",
    "Playwright drives modern browsers quickly and reliably for automated website checks and visual testing",
    "Scrapy is a fast Python crawling tool built for collecting organized data from large websites safely",
    "Requests makes calling web APIs from Python feel simple with easy headers cookies and clean responses",

    # Testing Git and Practices
    "Git saves the history of your code so teams can work in parallel branches and undo mistakes safely",
    "GitHub stores Git projects online with pull requests code reviews issue lists and team discussions",
    "GitLab combines code hosting automated pipelines and security checks together inside one handy platform",
    "Bitbucket hosts private Git repositories and connects smoothly with Jira task boards for agile teams",
    "Bash shell scripting automates boring folder tasks server checks and file updates right from the terminal",
    "Pytest makes writing Python tests clean and simple with clear error output and reusable setup helpers",
    "Unit testing checks each small function alone so developers trust their code after every new change",
    "Agile encourages small steady improvements frequent feedback and quick learning over long rigid plans",
    "Scrum organizes work into short focused sprints with clear goals daily check ins and team reviews",
    "Jira tracks bugs tasks and sprint boards so large software teams know what to build next",
    "Confluence is a shared team notebook for guides project plans architecture notes and meeting summaries",
    "Asana and Trello organize daily work visually with clean cards checklists owners and due dates",
    "SendGrid delivers welcome emails password resets and receipts reliably so messages land in the inbox",
    "Mailchain lets people send private encrypted messages across modern wallet identities and web apps",

    # Monitoring and Observability
    "Prometheus gathers server speed numbers over time and fires helpful alerts whenever something slows down",
    "Grafana turns raw system numbers into bright live dashboards that teams watch during busy launches",
    "Sentry catches live app crashes and shows the exact line of code that broke for your users",
    "New Relic watches website speed server health and slow database queries inside one clear dashboard",
    "OpenTelemetry gives apps a standard way to share logs timings and health signals with any tool",
    "Datadog brings logs metrics and alerts together so engineers fix cloud issues before users notice",

    # Other Technologies
    "REST APIs organize backend features around clean web links and standard verbs like get post and delete",
    "WebSockets keep one open pipe between browser and server so chat and racing games update live",
    "Redis keeps hot data right in memory so logins caches and leaderboards respond in a split second",
    "RabbitMQ passes jobs safely between backend services using tidy queues so slow tasks never freeze apps",
    "Stripe lets websites accept card payments and monthly plans securely through clean developer tools",
    "PayPal helps shoppers pay online around the world in many currencies using one simple account",
    "JSON Web Tokens carry a signed user badge so servers verify who is logged in quickly",
    "OAuth lets users sign into a new app safely without ever sharing their real main password",
    "Data visualization turns long columns of numbers into clean charts that tell an instant clear story",
]

# Fun everyday random paragraphs (~25% mix alongside tech definitions!)
RANDOM_EVERYDAY = [
    "A ripe yellow mango tastes sweet and juicy on a warm summer afternoon beside a cool glass of water",
    "Fresh oranges are full of bright citrus flavor and bring cheerful energy to a simple morning breakfast",
    "An elephant is the largest land animal and remembers distant water holes across wide sunny grasslands",
    "Morning sunlight slips through green mango leaves while small birds sing softly along the garden wall",
    "A golden bicycle rolls smoothly down a quiet village lane past shady trees and open flower fields",
    "Warm rain taps gently on the window glass while the smell of fresh coffee fills the cozy kitchen",
    "Fluffy white clouds drift lazily across a clear blue sky above rolling hills and winding rivers",
    "Ocean waves roll onto soft golden sand and sparkle brightly under the calm afternoon sun",
    "A good wooden guitar fills an evening room with soft warm melodies that help everyone unwind",
    "Curious honeybees fly from sunflower to sunflower gathering sweet nectar to bring back to the hive",
    "Crisp mountain air feels fresh after a short morning walk through tall pine trees and quiet valleys",
    "A playful young panda sits among tall bamboo shoots munching happily throughout the cool afternoon",
    "Night trains glide smoothly across silent bridges while tiny yellow window lights blink across the hills",
    "Freshly baked bread smells wonderful when sliced warm with butter beside a hot bowl of vegetable soup",
    "A tidy notebook and a smooth black pen make planning simple daily goals calm and enjoyable",
    "Bright stars shine clearly far away from city lights turning the midnight sky into a silver map",
]

# Rich real-word dictionary covering every letter a-z so weak-key practice always picks real words!
PRACTICE_WORD_BANK = [
    "about", "above", "across", "active", "adjust", "advice", "affect", "afford", "almost", "always",
    "amazing", "anchor", "animal", "answer", "appeal", "around", "arrive", "artist", "aspect", "attack",
    "autumn", "avenue", "backup", "balance", "banana", "basket", "battle", "beauty", "become", "before",
    "behind", "belief", "belong", "better", "beyond", "binary", "border", "bottle", "branch", "breeze",
    "bridge", "bright", "bronze", "budget", "buffer", "build", "bundle", "butter", "button", "camera",
    "campus", "cancel", "canvas", "carbon", "career", "castle", "caught", "center", "chance", "change",
    "charge", "choice", "circle", "clever", "client", "clouds", "coffee", "column", "common", "commit",
    "corner", "cosmic", "cotton", "course", "create", "credit", "crisis", "custom", "danger", "decide",
    "deeply", "defend", "define", "degree", "deploy", "desert", "design", "detail", "device", "dialog",
    "digest", "dinner", "direct", "doctor", "domain", "double", "dragon", "driver", "during", "earned",
    "easily", "editor", "effect", "effort", "either", "energy", "engine", "enough", "ensure", "entire",
    "entity", "equity", "escape", "events", "exact", "exceed", "except", "excuse", "exists", "expand",
    "expect", "expert", "export", "extend", "fabric", "factor", "fairly", "family", "famous", "faster",
    "father", "fellow", "fewer", "filter", "finger", "finish", "fiscal", "flavor", "flight", "flower",
    "fluent", "flying", "follow", "forest", "forget", "format", "former", "freeze", "friend", "frozen",
    "future", "galaxy", "garden", "gather", "gentle", "global", "golden", "govern", "growth", "guitar",
    "handle", "happen", "harbor", "health", "height", "hidden", "higher", "hockey", "holder", "honest",
    "horizon", "hosted", "hunger", "hunter", "impact", "import", "income", "index", "inject", "inline",
    "input", "insert", "inside", "intend", "invest", "invite", "island", "itself", "jacket", "jigsaw",
    "jockey", "jogger", "joined", "joking", "journal", "journey", "joyful", "judges", "jungle", "junior",
    "kernel", "keypad", "kidney", "killer", "kindle", "kindly", "knight", "knives", "knock", "known",
    "label", "ladder", "lambda", "laptop", "launch", "layers", "layout", "leader", "legacy", "length",
    "lesson", "letter", "likely", "linked", "liquid", "listen", "little", "living", "locked", "logger",
    "london", "longer", "lovely", "luxury", "magnet", "manage", "mango", "manual", "margin", "market",
    "master", "matrix", "matter", "meadow", "medium", "member", "memory", "mental", "mentor", "method",
    "middle", "mining", "mirror", "mobile", "modern", "module", "moment", "monkey", "mother", "motion",
    "museum", "music", "mutual", "myself", "narrow", "nation", "native", "nature", "nearby", "nearly",
    "nested", "net", "neuron", "nobody", "normal", "notice", "notify", "number", "object", "obtain",
    "office", "offset", "online", "option", "orange", "origin", "output", "oxygen", "packet", "palace",
    "panels", "parent", "parser", "party", "patent", "pencil", "people", "period", "permit", "person",
    "phrase", "pickle", "pillow", "planet", "player", "please", "plenty", "pocket", "poetry", "points",
    "polish", "portal", "poster", "potato", "powder", "prefix", "pretty", "price", "prison", "profit",
    "prompt", "proper", "public", "purple", "puzzle", "python", "quaint", "quartz", "queens", "quench",
    "query", "quests", "queues", "quicker", "quiet", "quilts", "quinoa", "quirky", "quiver", "quoted",
    "rabbit", "racing", "radius", "random", "ranger", "rather", "rating", "reader", "really", "reason",
    "recall", "recent", "record", "reduce", "refine", "reflex", "region", "reject", "relate", "relief",
    "remain", "remote", "remove", "repair", "repeat", "report", "rescue", "resize", "result", "retail",
    "retain", "return", "reveal", "review", "reward", "rhythm", "ribbon", "richer", "riding", "rising",
    "robust", "rocket", "roller", "rotate", "router", "rowing", "rubber", "ruling", "runner", "rustic",
    "safety", "salary", "salmon", "sample", "sandal", "saturn", "saving", "scalar", "schema", "school",
    "screen", "script", "scroll", "search", "season", "second", "secret", "sector", "secure", "select",
    "seller", "sender", "senior", "sensor", "series", "server", "settle", "shadow", "shared", "shield",
    "shorts", "should", "shower", "signal", "silver", "simple", "singer", "single", "sister", "sketch",
    "skills", "sleeve", "smooth", "socket", "softly", "source", "speech", "sphere", "spider", "spirit",
    "splash", "spring", "square", "stable", "stages", "stairs", "status", "steady", "stream", "street",
    "strike", "string", "strong", "studio", "submit", "subtle", "sudden", "summer", "summit", "sunset",
    "supply", "surely", "survey", "switch", "symbol", "syntax", "system", "tablet", "tackle", "talent",
    "target", "taught", "temple", "tenant", "tender", "tennis", "terror", "thanks", "theory", "things",
    "thread", "thrive", "ticket", "timber", "timing", "tissue", "toggle", "tomato", "tongue", "topics",
    "toward", "tracer", "tracks", "travel", "trials", "trophy", "tunnel", "turned", "turtle", "twelve",
    "typing", "unique", "united", "unless", "unlike", "unlock", "update", "upload", "useful", "valley",
    "values", "vanish", "vector", "velvet", "vendor", "verify", "versal", "vessel", "victor", "viewer",
    "violin", "violet", "vision", "visual", "voiced", "volume", "voting", "voyage", "waited", "walker",
    "wallet", "walnut", "wander", "warmly", "wealth", "weapon", "weekly", "weight", "welder", "wheels",
    "whisky", "widget", "window", "winner", "winter", "wiring", "wisdom", "within", "wizard", "wonder",
    "wooden", "worker", "worthy", "wrench", "writer", "yellow", "yogurt", "zephyr", "zeroes", "zigzag",
    "zipper", "zodiac", "zombie", "zoning", "zoomed",
]

CODE_SNIPPETS = [
    "const speed = Math.round(distance / time)",
    "def hello name return f welcome name",
    "select username best wpm from race results order by best wpm desc",
]


def _pure_letters_only(text: str, capitalization: bool = True) -> str:
    """Strictly removes ALL hyphens, punctuation, digits, and symbols — pure letters and spaces only!"""
    # Replace hyphens/slashes with spaces first so compound words stay separated cleanly
    cleaned = re.sub(r"[-_/]", " ", text)
    # Remove everything except ASCII letters and spaces
    cleaned = re.sub(r"[^A-Za-z ]+", "", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    if not capitalization:
        cleaned = cleaned.lower()
    return cleaned


def generate_passage(
    content_mode: str = "sentences",
    difficulty: str = "medium",
    word_limit: int = 0,
    duration_seconds: int = 60,
    punctuation: bool = False,
    numbers: bool = False,
    capitalization: bool = True,
    custom_text: Optional[str] = None,
    weak_keys: Optional[List[str]] = None,
) -> str:
    if content_mode == "custom" and custom_text and custom_text.strip():
        return _pure_letters_only(custom_text, capitalization)

    target_words = word_limit if word_limit > 0 else max(38, min(680, int(duration_seconds * 1.15)))

    if content_mode == "weak_keys" and weak_keys:
        clean_keys = [k.lower() for k in weak_keys if len(k) == 1 and "a" <= k.lower() <= "z"][:5]
        if clean_keys:
            # Score every real word by how many weak-key letters it contains so weak keys appear OFTEN
            scored = []
            for w in PRACTICE_WORD_BANK:
                hits = sum(w.count(k) for k in clean_keys)
                if hits > 0:
                    scored.append((hits, w))
            scored.sort(key=lambda item: item[0], reverse=True)
            top_words = [w for _, w in scored[: max(28, min(90, len(scored)))]]
            # Guarantee every single targeted weak key gets frequent representation
            chosen: List[str] = []
            per_key_pools = {
                k: [w for w in PRACTICE_WORD_BANK if k in w]
                for k in clean_keys
            }
            for i in range(max(30, target_words)):
                k = clean_keys[i % len(clean_keys)]
                if i % 3 == 0 and per_key_pools[k]:
                    chosen.append(random.choice(per_key_pools[k]))
                elif top_words:
                    chosen.append(random.choice(top_words))
                else:
                    chosen.append(random.choice(PRACTICE_WORD_BANK))
            return _pure_letters_only(" ".join(chosen), False)
        return _pure_letters_only(" ".join(random.sample(PRACTICE_WORD_BANK, min(32, len(PRACTICE_WORD_BANK)))), False)

    if content_mode in ("words", "vocabulary"):
        pool = COMMON_WORDS + (HARD_VOCAB if difficulty in ("hard", "advanced") or content_mode == "vocabulary" else [])
        words = [random.choice(pool) for _ in range(target_words)]
        return _pure_letters_only(" ".join(words), capitalization)

    if content_mode == "code":
        pool = CODE_SNIPPETS[:]
        random.shuffle(pool)
        return _pure_letters_only(" ".join(pool), False)

    # Default (sentences, quotes, interview): ~75% simple tech definitions + ~25% fun everyday facts (mango, orange, elephant...)
    # ZERO hyphens, ZERO symbols — pure clean text characters only!
    tech_pool = TECH_DEFINITIONS[:]
    everyday_pool = RANDOM_EVERYDAY[:]
    random.shuffle(tech_pool)
    random.shuffle(everyday_pool)

    if difficulty == "beginner":
        tech_pool.sort(key=lambda s: len(s) + random.randint(0, 60))

    built: List[str] = []
    t_idx = 0
    e_idx = 0
    count = 0
    while len(" ".join(built).split()) < target_words:
        if count % 4 == 2:
            built.append(everyday_pool[e_idx % len(everyday_pool)])
            e_idx += 1
        else:
            built.append(tech_pool[t_idx % len(tech_pool)])
            t_idx += 1
        count += 1
        if count > 45:
            break

    text = " ".join(built)
    if word_limit > 0:
        text = " ".join(text.split()[:word_limit])
    return _pure_letters_only(text, capitalization)
