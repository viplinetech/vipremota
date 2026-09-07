// ─── VIPREMOTA JOB CATEGORIES DATA ───────────────────────────────
// Import this file into any page that needs job categories,
// specialties or role-based skill suggestions
// Usage: import { JOB_CATEGORIES, ROLE_SKILLS } from '../data/jobCategories';

export const JOB_CATEGORIES = [
  {
    id: 'tech',
    label: 'Tech & Development',
    icon: '💻',
    color: '#3B82F6',
    specialties: [
      'Frontend Development',
      'Backend Development',
      'Full Stack Development',
      'Mobile Development (iOS/Android)',
      'DevOps & Cloud Engineering',
      'QA & Software Testing',
      'Cybersecurity',
      'Blockchain & Web3',
      'Embedded Systems',
      'Game Development',
      'Data Engineering',
      'AI & Machine Learning',
      'API & Systems Integration',
    ],
  },
  {
    id: 'design',
    label: 'Design & Creative',
    icon: '🎨',
    color: '#8B5CF6',
    specialties: [
      'UI/UX Design',
      'Product Design',
      'Graphic Design',
      'Motion & Video Design',
      'Brand & Visual Identity',
      'Web Design',
      'Illustration',
      '3D Design & Animation',
      'Print & Publication Design',
      'Photography & Editing',
    ],
  },
  {
    id: 'marketing',
    label: 'Marketing & Growth',
    icon: '📈',
    color: '#EC4899',
    specialties: [
      'SEO & Search Marketing',
      'Paid Ads (Google/Meta)',
      'Social Media Marketing',
      'Email Marketing',
      'Content Marketing',
      'Influencer Marketing',
      'Affiliate Marketing',
      'Growth Hacking',
      'Community Management',
      'Brand Strategy',
    ],
  },
  {
    id: 'writing',
    label: 'Writing & Content',
    icon: '✍️',
    color: '#F59E0B',
    specialties: [
      'Copywriting',
      'Technical Writing',
      'Content Writing & Blogging',
      'Ghostwriting',
      'Script Writing',
      'Editing & Proofreading',
      'UX Writing',
      'Grant Writing',
      'Proposal Writing',
      'Journalism & Reporting',
      'Social Media Content',
    ],
  },
  {
    id: 'support',
    label: 'Customer Support',
    icon: '🎧',
    color: '#22C55E',
    specialties: [
      'Customer Service',
      'Technical Support',
      'Live Chat Support',
      'Customer Success',
      'Community Support',
      'Help Desk & IT Support',
      'Call Centre Operations',
      'Onboarding Specialist',
    ],
  },
  {
    id: 'sales',
    label: 'Sales & Business Development',
    icon: '🤝',
    color: '#EF4444',
    specialties: [
      'Sales Development (SDR)',
      'Account Executive',
      'Business Development',
      'Partnership Management',
      'Lead Generation',
      'CRM Management',
      'Enterprise Sales',
      'SaaS Sales',
    ],
  },
  {
    id: 'operations',
    label: 'Business & Operations',
    icon: '⚙️',
    color: '#6B7280',
    specialties: [
      'Virtual Assistant',
      'Executive Assistant',
      'Project Management',
      'Operations Management',
      'Process Improvement',
      'Supply Chain & Logistics',
      'Administrative Support',
      'Office Management',
      'Business Analysis',
      'Strategy & Consulting',
    ],
  },
  {
    id: 'product',
    label: 'Product',
    icon: '📦',
    color: '#0EA5E9',
    specialties: [
      'Product Management',
      'Product Strategy',
      'Product Analytics',
      'Product Marketing',
      'Product Operations',
      'Agile & Scrum Mastery',
      'Road Mapping',
      'User Research',
    ],
  },
  {
    id: 'data',
    label: 'Data & Analytics',
    icon: '📊',
    color: '#10B981',
    specialties: [
      'Data Analysis',
      'Business Intelligence',
      'Data Science',
      'Data Visualization',
      'SQL & Database Management',
      'Statistical Modeling',
      'Research & Insights',
      'Market Research',
    ],
  },
  {
    id: 'finance',
    label: 'Finance & Accounting',
    icon: '💰',
    color: '#F59E0B',
    specialties: [
      'Bookkeeping',
      'Financial Analysis',
      'Accounting & Auditing',
      'Tax & Compliance',
      'Financial Modelling',
      'CFO Services',
      'Payroll Management',
      'Investment Analysis',
      'Crypto & DeFi Finance',
    ],
  },
  {
    id: 'hr',
    label: 'HR & Recruiting',
    icon: '👥',
    color: '#8B5CF6',
    specialties: [
      'Talent Acquisition',
      'HR Generalist',
      'Compensation & Benefits',
      'HR Operations',
      'Learning & Development',
      'Employer Branding',
      'Headhunting & Sourcing',
      'Onboarding & Culture',
    ],
  },
  {
    id: 'education',
    label: 'Education & Training',
    icon: '🎓',
    color: '#3B82F6',
    specialties: [
      'Curriculum Development',
      'Online Course Creation',
      'Tutoring & Coaching',
      'Corporate Training',
      'Instructional Design',
      'EdTech Content',
      'Language Teaching',
      'Skills Training',
    ],
  },
];

// ─── ROLE-BASED SKILL SUGGESTIONS ────────────────────────────────
// Returns suggested skills based on selected category IDs
export const ROLE_SKILLS = {
  tech: [
    'JavaScript','TypeScript','Python','Java','C#','PHP','Go','Rust','Swift','Kotlin',
    'React','Next.js','Vue.js','Angular','Node.js','Express.js','NestJS','Django','Laravel',
    'React Native','Flutter','Docker','Kubernetes','AWS','Google Cloud','Azure',
    'PostgreSQL','MongoDB','MySQL','Redis','GraphQL','REST API','Git','GitHub',
    'Linux','CI/CD','Terraform','Ansible','Nginx','Firebase',
  ],
  design: [
    'Figma','Adobe XD','Sketch','Photoshop','Illustrator','InDesign','After Effects',
    'Canva','Webflow','Framer','Prototyping','Wireframing','User Research','Usability Testing',
    'Design Systems','Typography','Color Theory','Motion Design','Blender','Cinema 4D',
    'Premiere Pro','DaVinci Resolve','Lightroom','Brand Design','Logo Design',
  ],
  marketing: [
    'SEO','Google Analytics','Google Ads','Meta Ads','Facebook Ads','TikTok Ads',
    'Mailchimp','HubSpot','Klaviyo','ActiveCampaign','Hootsuite','Buffer',
    'Ahrefs','SEMrush','Moz','Keyword Research','Content Strategy','A/B Testing',
    'Conversion Rate Optimization','Email Campaigns','Landing Pages','Funnel Building',
    'Affiliate Marketing','Influencer Outreach','Social Media Strategy',
  ],
  writing: [
    'Copywriting','SEO Writing','Blog Writing','Technical Writing','Ghost Writing',
    'Script Writing','Proofreading','Editing','Content Strategy','WordPress',
    'Grammarly','AP Style','Chicago Style','Brand Voice','Storytelling',
    'Research','Fact Checking','Long-form Content','Short-form Content',
    'Press Releases','White Papers','Case Studies','Email Copy','Ad Copy',
  ],
  support: [
    'Zendesk','Freshdesk','Intercom','HubSpot CRM','Salesforce','Zoho CRM',
    'Live Chat','Email Support','Phone Support','Ticketing Systems',
    'Customer Onboarding','Product Knowledge','Conflict Resolution',
    'SLA Management','Knowledge Base','Customer Retention','NPS',
    'CSAT','Help Scout','Crisp','Drift',
  ],
  sales: [
    'Salesforce','HubSpot','Pipedrive','Close CRM','Outreach','Apollo',
    'Cold Calling','Cold Emailing','LinkedIn Sales Navigator','Lead Qualification',
    'Discovery Calls','Demo Presentations','Proposal Writing','Contract Negotiation',
    'Account Management','Pipeline Management','Revenue Forecasting','B2B Sales',
    'SaaS Sales','Enterprise Sales','SDR','BDR','Account Executive',
  ],
  operations: [
    'Notion','Asana','Trello','Monday.com','ClickUp','Jira','Confluence',
    'Google Workspace','Microsoft Office','Excel','Data Entry','Scheduling',
    'Calendar Management','Travel Booking','Report Writing','Process Documentation',
    'SOP Creation','Vendor Management','Budget Management','Slack','Zoom',
    'Project Planning','Resource Allocation','Risk Management',
  ],
  product: [
    'Product Roadmapping','Jira','Confluence','Figma','Notion','Miro',
    'User Story Writing','Sprint Planning','Backlog Grooming','A/B Testing',
    'Feature Prioritization','OKRs','KPIs','Stakeholder Management',
    'Go-to-Market Strategy','Competitive Analysis','User Interviews',
    'Usability Testing','Product Analytics','Mixpanel','Amplitude','Heap',
  ],
  data: [
    'SQL','Python','R','Excel','Power BI','Tableau','Looker','Google Data Studio',
    'BigQuery','Snowflake','dbt','Pandas','NumPy','Scikit-learn','TensorFlow',
    'Statistics','Data Cleaning','Data Modelling','ETL Pipelines',
    'Dashboard Building','A/B Testing','Hypothesis Testing','Forecasting',
    'Google Analytics','Adobe Analytics',
  ],
  finance: [
    'QuickBooks','Xero','Sage','Excel','Financial Modelling','Budgeting',
    'Forecasting','IFRS','GAAP','Tax Filing','Payroll Processing',
    'Accounts Payable','Accounts Receivable','Bank Reconciliation',
    'Audit & Compliance','Cash Flow Management','Investment Analysis',
    'Financial Reporting','Cryptocurrency','DeFi','Bloomberg Terminal',
  ],
  hr: [
    'BambooHR','Workday','SAP SuccessFactors','Greenhouse','Lever','Recruitee',
    'LinkedIn Recruiter','Boolean Search','Talent Sourcing','Job Posting',
    'Interview Coordination','Onboarding','Performance Management',
    'Employee Relations','Policy Development','Compensation Benchmarking',
    'HRIS Systems','Employer Branding','Diversity & Inclusion',
    'Learning Management Systems','Training Development',
  ],
  education: [
    'Curriculum Design','Instructional Design','LMS Platforms','Teachable',
    'Thinkific','Moodle','Canvas','Google Classroom','Zoom','Loom',
    'Video Production','PowerPoint','Google Slides','E-learning',
    'SCORM','Adult Learning Principles','Assessment Design','Coaching',
    'Mentoring','Language Teaching','English as Second Language (ESL)',
    'Corporate Training','Workshop Facilitation',
  ],
};

// ─── AI SKILL SUGGESTIONS ─────────────────────────────────────────
// Returns a combined list of skills based on multiple selected categories
export const getAISkillSuggestions = (selectedCategoryIds) => {
  const allSkills = new Set();
  selectedCategoryIds.forEach(id => {
    const skills = ROLE_SKILLS[id] || [];
    skills.forEach(s => allSkills.add(s));
  });
  return [...allSkills];
};

// ─── GET SPECIALTIES FOR SELECTED CATEGORIES ──────────────────────
export const getSpecialtiesForCategories = (selectedCategoryIds) => {
  return JOB_CATEGORIES
    .filter(cat => selectedCategoryIds.includes(cat.id))
    .map(cat => ({
      categoryId:   cat.id,
      categoryLabel:cat.label,
      categoryColor:cat.color,
      categoryIcon: cat.icon,
      specialties:  cat.specialties,
    }));
};

// ─── GET CATEGORY BY ID ───────────────────────────────────────────
export const getCategoryById = (id) =>
  JOB_CATEGORIES.find(cat => cat.id === id);

// ─── POPULAR JOB ROLE HEADLINES ──────────────────────────────────
// Suggestions for the job role/headline field
export const JOB_ROLE_SUGGESTIONS = [
  'Senior Frontend Developer','Full Stack Engineer','React Developer',
  'Backend Developer (Node.js)','Mobile Developer (React Native)',
  'DevOps Engineer','Data Scientist','Machine Learning Engineer',
  'UI/UX Designer','Product Designer','Graphic Designer',
  'Digital Marketing Specialist','SEO Specialist','Social Media Manager',
  'Content Writer','Copywriter','Technical Writer',
  'Product Manager','Project Manager','Scrum Master',
  'Virtual Assistant','Executive Assistant','Operations Manager',
  'Customer Success Manager','Customer Support Specialist',
  'Sales Development Representative','Account Executive','Business Developer',
  'Data Analyst','Business Intelligence Analyst','Financial Analyst',
  'HR Manager','Talent Acquisition Specialist','Recruiter',
  'Instructional Designer','Online Course Creator','Corporate Trainer',
];