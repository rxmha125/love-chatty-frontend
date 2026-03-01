// Update this page (the content is just a fallback if you fail to update the page)

import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { isLoggedIn } from "@/lib/session";

const Index = () => {
  const navigate = useNavigate();

  useEffect(() => {
    navigate(isLoggedIn() ? "/chat/profile" : "/login");
  }, [navigate]);

  return null; // Render nothing while redirecting
};

export default Index;
