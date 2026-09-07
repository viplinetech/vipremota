const supabase = require('../config/db');

// Save a new application
const addApplication = async (req, res) => {
  try {
    const userId = req.user.id;
    const { job_id, cover_letter } = req.body;

    if (!job_id) {
      return res.status(400).json({
        message: 'Job ID is required'
      });
    }

    // Check if already applied
    const { data: existing } = await supabase
      .from('job_applications')
      .select('id')
      .eq('user_id', userId)
      .eq('job_id', job_id)
      .single();

    if (existing) {
      return res.status(400).json({
        message: 'You have already applied for this job'
      });
    }

    const { data, error } = await supabase
      .from('job_applications')          // ✅ correct table name
      .insert([{
        user_id: userId,
        job_id,
        status: 'applied',              // ✅ lowercase to match schema
        cover_letter: cover_letter || null
      }])
      .select()
      .single();

    if (error) {
      return res.status(500).json({
        message: 'Error saving application',
        error: error.message
      });
    }

    // Increment job application count (non-critical)
    try {
      await supabase.rpc('increment_application_count', { job_id_param: job_id });
    } catch (e) { console.error('increment_application_count error:', e.message); }

    res.json({
      message: 'Application saved successfully',
      application: data
    });

  } catch (error) {
    console.error('Application error:', error.message);
    res.status(500).json({
      message: 'Server error saving application'
    });
  }
};

// Get all user applications
const getApplications = async (req, res) => {
  try {
    const userId = req.user.id;

    const { data, error } = await supabase
      .from('job_applications')          // ✅ correct table name
      .select('*, jobs(title, company, company_logo, apply_link, salary_min, salary_max, salary_display, location)')
      .eq('user_id', userId)
      .order('applied_at', { ascending: false });  // ✅ correct column name

    if (error) {
      return res.status(500).json({
        message: 'Error getting applications',
        error: error.message
      });
    }

    res.json({
      message: 'Applications retrieved successfully',
      total: data.length,
      applications: data
    });

  } catch (error) {
    console.error('Get applications error:', error.message);
    res.status(500).json({
      message: 'Server error getting applications'
    });
  }
};

// Update application status
const updateApplication = async (req, res) => {
  try {
    const userId = req.user.id;
    const { id } = req.params;
    const { status } = req.body;

    // ✅ Valid statuses matching schema
    // 'preparing' added alongside 'interviewing' - set automatically when a
    // user starts Interview Prep for this application (see
    // interviewPrepController.js's generateSession), distinct from
    // 'interviewing' since starting prep doesn't confirm an employer has
    // actually scheduled a real interview yet.
    const validStatuses = ['applied', 'preparing', 'interviewing', 'offered', 'rejected', 'withdrawn'];

    if (status && !validStatuses.includes(status)) {
      return res.status(400).json({
        message: `Invalid status. Must be one of: ${validStatuses.join(', ')}`
      });
    }

    const { data, error } = await supabase
      .from('job_applications')          // ✅ correct table name
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', id)
      .eq('user_id', userId)
      .select()
      .single();

    if (error) {
      return res.status(500).json({
        message: 'Error updating application',
        error: error.message
      });
    }

    res.json({
      message: 'Application updated successfully',
      application: data
    });

  } catch (error) {
    console.error('Update application error:', error.message);
    res.status(500).json({
      message: 'Server error updating application'
    });
  }
};

// Delete application
const deleteApplication = async (req, res) => {
  try {
    const userId = req.user.id;
    const { id } = req.params;

    const { error } = await supabase
      .from('job_applications')          // ✅ correct table name
      .delete()
      .eq('id', id)
      .eq('user_id', userId);

    if (error) {
      return res.status(500).json({
        message: 'Error deleting application',
        error: error.message
      });
    }

    res.json({
      message: 'Application deleted successfully'
    });

  } catch (error) {
    console.error('Delete application error:', error.message);
    res.status(500).json({
      message: 'Server error deleting application'
    });
  }
};

module.exports = {
  addApplication,
  getApplications,
  updateApplication,
  deleteApplication
};
