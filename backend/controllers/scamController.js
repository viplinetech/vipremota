const axios = require('axios');

const checkJobScam = async (req, res) => {
  try {
    const { jobTitle, company, description, applyLink, salary } = req.body;

    if (!description) {
      return res.status(400).json({ 
        message: 'Job description is required' 
      });
    }

    let scamScore = 0;
    const redFlags = [];
    const greenFlags = [];

    // Check 1: Unrealistic salary
    if (salary && salary > 50000) {
      scamScore += 20;
      redFlags.push('Salary seems unrealistically high');
    }

    // Check 2: Common scam phrases
    const scamPhrases = [
      'send fee',
      'training fee',
      'registration fee',
      'pay before',
      'send your bvn',
      'wire transfer',
      'western union',
      'make money fast',
      'no experience needed',
      'earn from home easily',
      'guaranteed income',
      'work from home earn',
      'daily payment',
      'task based',
      'rate products',
      'subscribe channels'
    ];

    const descriptionLower = description.toLowerCase();
    scamPhrases.forEach(phrase => {
      if (descriptionLower.includes(phrase)) {
        scamScore += 25;
        redFlags.push(`Suspicious phrase detected: "${phrase}"`);
      }
    });

    // Check 3: Gmail or suspicious email
    if (applyLink && applyLink.includes('gmail.com')) {
      scamScore += 20;
      redFlags.push('Application via Gmail is suspicious');
    }

    // Check 4: Legitimate job indicators
    const legitimatePhrases = [
      'benefits',
      'health insurance',
      'pto',
      'paid time off',
      'equity',
      'salary range',
      'interview process',
      'background check',
      'team',
      'company culture'
    ];

    legitimatePhrases.forEach(phrase => {
      if (descriptionLower.includes(phrase)) {
        scamScore -= 5;
        greenFlags.push(`Legitimate indicator: "${phrase}"`);
      }
    });

    // Check 5: Apply link domain
    if (applyLink) {
      const legitimateDomains = [
        'linkedin.com',
        'indeed.com',
        'glassdoor.com',
        'greenhouse.io',
        'lever.co',
        'workday.com',
        'bamboohr.com',
        'remotejobs.org',
        'remotive.com'
      ];

      const isLegitimate = legitimateDomains.some(domain => 
        applyLink.includes(domain)
      );

      if (isLegitimate) {
        scamScore -= 20;
        greenFlags.push('Application link from trusted platform');
      }
    }

    // Keep score between 0 and 100
    scamScore = Math.max(0, Math.min(100, scamScore));

    // Verdict
    let verdict;
    let status;

    if (scamScore >= 50) {
      verdict = 'HIGH RISK: This job shows multiple scam indicators. Do not apply or send any money.';
      status = 'danger';
    } else if (scamScore >= 25) {
      verdict = 'CAUTION: This job has some suspicious elements. Research the company carefully before applying.';
      status = 'warning';
    } else {
      verdict = 'LOOKS LEGITIMATE: No major red flags detected. Safe to apply.';
      status = 'safe';
    }

    res.json({
      message: 'Scam check complete',
      result: {
        scamScore,
        status,
        verdict,
        redFlags,
        greenFlags
      }
    });

  } catch (error) {
    console.error('Scam check error:', error.message);
    res.status(500).json({ 
      message: 'Error checking job',
      error: error.message
    });
  }
};

module.exports = { checkJobScam };